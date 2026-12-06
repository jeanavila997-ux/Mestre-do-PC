#!/usr/bin/env node

/**
 * Rotas Bridge do "browser-agent.local" — Mestre do PC V10/V11.
 * A extensão executa ferramentas medium/high SOMENTE com um Receibo de
 * Aprovação Ed25519 assinado no navegador e validado aqui:
 *   - chave pública registrada por deviceId (1ª geração registra, depois trava)
 *   - nonce de uso único (persistido em v10/data/bridge/recebidos.json)
 *   - validade de 10 minutos; hash canônico dos args precisa bater
 * Nada aqui executa PowerShell livre: só salvar-em-raiz-autorizada e abrir
 * apps de uma allowlist fixa, ambos por spawn sem shell (sem injeção).
 */

import { randomUUID, createHash, createPublicKey, verify as cryptoVerify } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { canonicalArgs } from "./security/approvals.js";
import { auditLog, AuditLevel } from "../mcp-server/audit-logger.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BRIDGE_DIR = join(__dirname, "data", "bridge");
const CHAVES_DIR = join(BRIDGE_DIR, "chaves");
const RECEBIDOS_FILE = join(BRIDGE_DIR, "recebidos.json");

const VALIDADE_MS = 10 * 60 * 1000;
const LIMITE_ARQUIVO_BYTES = 2 * 1024 * 1024;
const EXTESOES_BERRIGAIS = ["md", "txt", "json", "csv"];

/** Raízes onde a Bridge pode gravar/abrir arquivos (env separa por ';'). */
function raizesAutorizadas() {
  const padrao = join(process.env.USERPROFILE || process.env.HOME || "", "Projetos");
  const lista = (process.env.MESTRE_BRIDGE_ROOTS || padrao).split(";").map((s) => resolve(s.trim())).filter(Boolean);
  return lista;
}

function dentroDasRaizes(caminho) {
  return raizesAutorizadas().some((raiz) => {
    const rel = relative(raiz, caminho);
    return rel && !rel.startsWith("..") && !isAbsolute(rel);
  });
}

function deBase64Url(texto) {
  const base64 = String(texto).replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(base64 + "===".slice((base64.length + 3) % 4), "base64");
}

function hashDeArgs(args) {
  return createHash("sha256").update(canonicalArgs(args), "utf8").digest("hex");
}

function sendJsonResponse(res, status, body, allowedOrigin) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Access-Control-Allow-Origin": allowedOrigin || "",
    "Cache-Control": "no-store",
  });
  return res.end(payload);
}

function readBody(req, limite = 3 * 1024 * 1024) {
  return new Promise((resolveBody, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > limite) { req.destroy(); reject(new Error("Corpo grande demais.")); }
    });
    req.on("end", () => {
      if (!data) return resolveBody({});
      try { resolveBody(JSON.parse(data)); } catch { reject(new Error("Corpo não é JSON válido.")); }
    });
    req.on("error", () => reject(new Error("Falha ao ler o corpo.")));
  });
}

/* ---------- nonces de uso único (persistidos) ---------- */

let nonces = null;
function carregarNonces() {
  if (nonces) return nonces;
  try {
    nonces = JSON.parse(readFileSync(RECEBIDOS_FILE, "utf8"));
  } catch {
    nonces = {};
  }
  return nonces;
}
function guardarNonce(nonce) {
  const mapa = carregarNonces();
  mapa[nonce] = Date.now();
  const chaves = Object.keys(mapa);
  if (chaves.length > 10000) {
    for (const [n, ts] of Object.entries(mapa)) if (Date.now() - ts > 24 * 3600e3) delete mapa[n];
  }
  try {
    mkdirSync(BRIDGE_DIR, { recursive: true });
    writeFileSync(RECEBIDOS_FILE, JSON.stringify(mapa), "utf8");
  } catch { /* auditoria não bloqueia */ }
}

/* ---------- receibos válidos emMemória (a chamada seguinte os consome ---------- */

const receitosAtivos = new Map(); // id -> { deviceId, acao, argsHash, expiraEm }

function validarAssinatura(receibo, publicKeyJwk, mensagemCorreta) {
  try {
    const publicKey = createPublicKey({ key: publicKeyJwk, format: "jwk" });
    const mensagem = `${receibo.acao}|${receibo.argsHash}|${receibo.nonce}|${receibo.timestamp}`;
    if (mensagem !== mensagemCorreta) return false;
    return cryptoVerify(null, Buffer.from(mensagem, "utf8"), publicKey, deBase64Url(receibo.assinatura));
  } catch {
    return false;
  }
}

function chaveRegistrada(deviceId) {
  try {
    return JSON.parse(readFileSync(join(CHAVES_DIR, `${deviceId}.json`), "utf8"));
  } catch {
    return null;
  }
}

/**
 * POST /bridge/receibo — valida (ou registra) a chave e o receibo; devolve um
 * id de receibo para usar na chamada Bridge imediatamente seguinte.
 */
async function endpointReceibo(req, res, { isAuthorized, allowedOrigin }) {
  if (!isAuthorized(req)) return sendJsonResponse(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
  let body;
  try {
    body = await readBody(req, 64 * 1024);
  } catch (erro) {
    return sendJsonResponse(res, 400, { error: erro.message }, allowedOrigin);
  }
  const receibo = body?.receibo || {};
  const { publicKeyJwk } = body;
  for (const campo of ["deviceId", "acao", "argsHash", "nonce", "timestamp", "assinatura"]) {
    if (typeof receibo[campo] !== "string" || !receibo[campo]) {
      return sendJsonResponse(res, 400, { error: `receibo.${campo} ausente.` }, allowedOrigin);
    }
  }
  if (!publicKeyJwk || typeof publicKeyJwk !== "object" || publicKeyJwk.kty !== "OKP" || publicKeyJwk.crv !== "Ed25519") {
    return sendJsonResponse(res, 400, { error: "publicKeyJwk deve ser Ed25519 (OKP)." }, allowedOrigin);
  }
  if (receibo.acao !== body.acao || receibo.argsHash !== body.argsHash) {
    return sendJsonResponse(res, 400, { error: "receibo não casa com acao/argsHash informados." }, allowedOrigin);
  }
  if (Date.now() - Date.parse(receibo.timestamp) > VALIDADE_MS) {
    return sendJsonResponse(res, 401, { error: "Receibo expirado (validade 10 min)." }, allowedOrigin);
  }
  const carregada = chaveRegistrada(receibo.deviceId);
  if (carregada) {
    if (JSON.stringify(carregada) !== JSON.stringify(publicKeyJwk)) {
      await auditLog(AuditLevel.WARNING, "bridge-chave-divergente", { deviceId: receibo.deviceId }, "browser-extension");
      return sendJsonResponse(res, 409, { error: "Chave pública divergente para este deviceId." }, allowedOrigin);
    }
  } else {
    mkdirSync(CHAVES_DIR, { recursive: true });
    writeFileSync(join(CHAVES_DIR, `${receibo.deviceId}.json`), JSON.stringify(publicKeyJwk), "utf8");
    await auditLog(AuditLevel.INFO, "bridge-chave-registrada", { deviceId: receibo.deviceId }, "browser-extension");
  }
  const nonc = carregarNonces();
  if (nonc[receibo.nonce]) return sendJsonResponse(res, 409, { error: "Nonce já utilizado (replay bloqueado)." }, allowedOrigin);
  if (!validarAssinatura(receibo, publicKeyJwk, `${receibo.acao}|${receibo.argsHash}|${receibo.nonce}|${receibo.timestamp}`)) {
    return sendJsonResponse(res, 401, { error: "Assinatura Ed25519 inválida." }, allowedOrigin);
  }
  guardarNonce(receibo.nonce);
  const id = `rec-${randomUUID()}`;
  receitosAtivos.set(id, { deviceId: receibo.deviceId, acao: receibo.acao, argsHash: receibo.argsHash, expiraEm: Date.now() + VALIDADE_MS });
  return sendJsonResponse(res, 201, { ok: true, id, acao: receibo.acao }, allowedOrigin);
}

/** Consome um receito ativo e casa ação/hashes. Lança erro textual em falha. */
function consumirReceibo(id, acaoEsperada, args) {
  const receibo = receitosAtivos.get(String(id || ""));
  if (!receibo) throw new Error("Receibo inexistente ou já consumido — aprove novamente.");
  if (receibo.expiraEm < Date.now()) { receitosAtivos.delete(id); throw new Error("Receibo expirado — aprove novamente."); }
  if (receibo.acao !== acaoEsperada) throw new Error(`Receibo é para "${receibo.acao}", não "${acaoEsperada}".`);
  if (receibo.argsHash !== hashDeArgs(args)) throw new Error("Hash dos argumentos diverge do receibo assinado.");
  receitosAtivos.delete(id);
  return receibo;
}

/* POST /bridge/salvar-arquivo — grava texto dentro das raízes autorizadas. */
async function endpointSalvar(req, res, { isAuthorized, allowedOrigin }) {
  if (!isAuthorized(req)) return sendJsonResponse(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
  let body;
  try {
    body = await readBody(req);
  } catch (erro) {
    return sendJsonResponse(res, 400, { error: erro.message }, allowedOrigin);
  }
  const args = { path: String(body?.caminho || ""), content: String(body?.conteudo ?? ""), format: String(body?.formato || "") };
  if (!args.path || !args.format) return sendJsonResponse(res, 400, { error: "campos obrigatórios: caminho, conteúdo, formato." }, allowedOrigin);
  try {
    consumirReceibo(body?.receiboId, "bridge.save_local_file", args);
  } catch (erro) {
    return sendJsonResponse(res, 401, { error: erro.message }, allowedOrigin);
  }
  const nomeSemPasta = args.path.split(/[\\/]/).pop() || "";
  const sufixo = nomeSemPasta.includes(".") ? nomeSemPasta.split(".").pop().toLowerCase() : args.format.toLowerCase();
  if (!EXTESOES_BERRIGAIS.includes(sufixo)) {
    return sendJsonResponse(res, 400, { error: `extensão ".${sufixo}" não autorizada (use md, txt json, csv).` }, allowedOrigin);
  }
  if (/\.env|^secrets|^senhas|^tokens/i.test(nomeSemPasta.toLowerCase())) {
    return sendJsonResponse(res, 403, { error: "Nome de arquivo sensível bloqueeado." }, allowedOrigin);
  }
  if (Buffer.byteLength(args.content, "utf8") > LIMITE_ARQUIVO_BYTES) {
    return sendJsonResponse(res, 413, { error: "Conteúdo acima de 2 MB." }, allowedOrigin);
  }
  const alvo = isAbsolute(args.path) ? resolve(args.path) : resolve(raizesAutorizadas()[0], args.path);
  if (!dentroDasRaizes(alvo)) {
    return sendJsonResponse(res, 403, { error: `Fora das raízes autorizadas (${raizesAutorizadas().join("; ")}).` }, allowedOrigin);
  }
  const { mkdirSync, writeFileSync } = await import("node:fs");
  try {
    mkdirSync(dirname(alvo), { recursive: true });
    writeFileSync(alvo, args.content, "utf8");
  } catch (erro) {
    return sendJsonResponse(res, 500, { error: `Falha ao gravar: ${erro.message}` }, allowedOrigin);
  }
  await auditLog(AuditLevel.INFO, "bridge-arquivo-salvo", { receiboId: body?.receiboId, caminho: alvo, bytes: Buffer.byteLength(args.content, "utf8") }, "browser-extension");
  return sendJsonResponse(res, 201, { ok: true, caminho: alvo, bytes: Buffer.byteLength(args.content, "utf8") }, allowedOrigin);
}

/* POST /bridge/abrir — apps de allowlist fixa, spawn SEM shell. */
const APPS_ABERTURA = {
  notepad: { exe: join(process.env.WINDIR || "C:\\Windows", "System32", "notepad.exe"), exigeArquivo: true },
  explorer: { exe: join(process.env.WINDIR || "C:\\Windows", "explorer.exe"), exigeArquivo: false },
};
async function endpointAbrir(req, res, { isAuthorized, allowedOrigin }) {
  if (!isAuthorized(req)) return sendJsonResponse(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
  let body;
  try {
    body = await readBody(req, 32 * 1024);
  } catch (erro) {
    return sendJsonResponse(res, 400, { error: erro.message }, allowedOrigin);
  }
  const app = String(body?.app || "").toLowerCase();
  const alvo = String(body?.alvo || "");
  const args = { app_name: app, target: alvo };
  try {
    consumirReceibo(body?.receiboId, "bridge.open_local_app", args);
  } catch (erro) {
    return sendJsonResponse(res, 401, { error: erro.message }, allowedOrigin);
  }
  const appInfo = APPS_ABERTURA[app];
  if (!appInfo) {
    return sendJsonResponse(res, 400, { error: `App não autorizado: "${app}". Allowlist: ${Object.keys(APPS_ABERTURA).join(", ")}.` }, allowedOrigin);
  }
  const eURL = /^https:\/\/[^\s"'<>]+$/.test(alvo);
  const caminho = isAbsolute(alvo) ? resolve(alvo) : resolve(raizesAutorizadas()[0], alvo);
  const eArquivoAutorizado = !eURL && dentroDasRaizes(caminho) && existsSync(caminho);
  if (!eURL && !eArquivoAutorizado) {
    return sendJsonResponse(res, 403, { error: "Alvo precisa ser URL https ou arquivo dentro das raízes autorizadas." }, allowedOrigin);
  }
  if (appInfo.exigeArquivo && !eArquivoAutorizado) {
    return sendJsonResponse(res, 400, { error: `"${app}" só abre arquivos locais das raízes autorizadas.` }, allowedOrigin);
  }
  if (eURL && appInfo.exigeArquivo) {
    return sendJsonResponse(res, 400, { error: `"${app}" não abre URLs.` }, allowedOrigin);
  }
  const alvoFinal = eURL ? alvo : caminho;
  let pid = null;
  try {
    const filho = spawn(appInfo.exe, [alvoFinal], { shell: false, detached: true, stdio: "ignore" });
    filho.unref();
    pid = filho.pid ?? null;
  } catch (erro) {
    return sendJsonResponse(res, 500, { error: `Falha ao abrir: ${erro.message}` }, allowedOrigin);
  }
  await auditLog(AuditLevel.INFO, "bridge-app-aberto", { app, alvo: alvoFinal.slice(0, 200), pid }, "browser-extension");
  return sendJsonResponse(res, 200, { ok: true, app, alvo: alvoFinal, pid }, allowedOrigin);
}

export async function handleBridgeRoutes(req, res, url, { isAuthorized, allowedOrigin }) {
  const path = url.pathname;
  if (path !== "/bridge" && !path.startsWith("/bridge/")) return false;
  if (req.method === "OPTIONS") return sendJsonResponse(res, 204, {}, allowedOrigin);
  if (path === "/bridge/status" && req.method === "GET") {
    if (!isAuthorized(req)) return sendJsonResponse(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
    return sendJsonResponse(res, 200, {
      ok: true, validadeMs: VALIDADE_MS, raizes: raizesAutorizadas(),
      apps: Object.keys(APPS_ABERTURA), receitosAtivos: receitosAtivos.size,
    }, allowedOrigin);
  }
  if (path === "/bridge/receibo" && req.method === "POST") return endpointReceibo(req, res, { isAuthorized, allowedOrigin });
  if (path === "/bridge/salvar-arquivo" && req.method === "POST") return endpointSalvar(req, res, { isAuthorized, allowedOrigin });
  if (path === "/bridge/abrir" && req.method === "POST") return endpointAbrir(req, res, { isAuthorized, allowedOrigin });
  return sendJsonResponse(res, 404, { error: "Rota de bridge desconhecida." }, allowedOrigin);
}

try {
  mkdirSync(CHAVES_DIR, { recursive: true });
} catch { /* criado sob demanda */ }
