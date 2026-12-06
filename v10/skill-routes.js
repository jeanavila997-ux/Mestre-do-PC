#!/usr/bin/env node

/**
 * Rotas de Habilidades geradas pela extensão do navegador - Mestre do PC V10/V11.
 * O painel (v10/) e agentes locais leem v10/data/skills; a extensão grava aqui
 * com o token dela (X-Mestre-Extension-Token). Nada aqui executa comandos:
 * as habilidades são conteúdo (texto), lidas por humanos e pelo agente local.
 */

import { readFile, writeFile, readdir, mkdir, unlink, stat } from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { auditLog, AuditLevel } from "../mcp-server/audit-logger.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILLS_DIR = process.env.MESTRE_SKILLS_DIR || join(__dirname, "data", "skills");

const LIMITE_NOME = 80;
const LIMITE_DESCRICAO = 400;
const LIMITE_ENTRADA = 200;
const LIMITE_EXEMPLO = 600;
const LIMITE_ORIGEM = 300;
const LIMITE_LOTE = 10;

function sendJsonResponse(res, status, body, allowedOrigin) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Access-Control-Allow-Origin": allowedOrigin || "",
    "Cache-Control": "no-store",
  });
  // Retorna o próprio res (truthy): o launcher usa o valor como "rota tratada".
  return res.end(payload);
}

function readBody(req, limite = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > limite) {
        req.destroy();
        reject(new Error("Corpo grande demais."));
      }
    });
    req.on("end", () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error("Corpo não é JSON válido."));
      }
    });
    req.on("error", () => reject(new Error("Falha ao ler o corpo.")));
  });
}

/** Slug seguro: só [a-z0-9-]; nunca permite ".." nem barra. */
export function slugDeHabilidade(nome, fallback = "habilidade") {
  const slug = String(nome || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || fallback;
}

/** Normaliza e valida uma habilidade vinda da extensão. Retorna null se inválida. */
function normalizarHabilidade(item) {
  if (!item || typeof item !== "object") return null;
  const nome = String(item.nome ?? item.name ?? "").trim().slice(0, LIMITE_NOME);
  if (!nome) return null;
  return {
    nome,
    descricao: String(item.descricao ?? item.description ?? "").trim().slice(0, LIMITE_DESCRICAO),
    entrada: String(item.entrada ?? item.input ?? "").trim().slice(0, LIMITE_ENTRADA),
    exemplo: String(item.exemplo ?? item.example ?? "").trim().slice(0, LIMITE_EXEMPLO),
    origem: String(item.origem ?? item.source ?? "").trim().slice(0, LIMITE_ORIGEM),
    tipo: String(item.tipo ?? item.formato ?? "").trim().slice(0, 20),
  };
}

function caminhoJson(slug) {
  return join(SKILLS_DIR, `${slug}.json`);
}

function caminhoMarkdown(slug) {
  return join(SKILLS_DIR, slug, "SKILL.md");
}

/** SKILL.md no formato lido por agentes locais (front-matter + passos). */
export function habilidadeMarkdown(habilidade, { criadoEm = "" } = {}) {
  const h = normalizarHabilidade(habilidade) || {};
  return [
    "---",
    `name: ${h.nome || "sem nome"}`,
    `description: ${(h.descricao || "").replace(/\n/g, " ")}`,
    `source: ${h.origem || ""}`,
    `created: ${criadoEm || new Date().toISOString()}`,
    "---",
    "",
    `# ${h.nome || "Habilidade"}`,
    "",
    h.descricao || "",
    "",
    "## Entrada necessária",
    "",
    h.entrada || "—",
    "",
    "## Passos",
    "",
    h.exemplo || "—",
    "",
  ].join("\n");
}

/** Salva (cria ou atualiza) habilidade; devolve o slug usado. */
async function salvarNoDisco(item, agora) {
  const base = slugDeHabilidade(item.nome);
  let slug = base;
  let existente = null;
  try {
    existente = JSON.parse(await readFile(caminhoJson(slug), "utf8"));
  } catch {
    /* não existe ainda */
  }
  // Mesmo nome + mesma origem: atualiza. Senão, procura um slug livre (-2, -3…).
  if (existente && (existente.origem || "") !== (item.origem || "")) {
    for (let i = 2; i <= 99; i += 1) {
      const candidato = `${base}-${i}`;
      if (!existsSync(caminhoJson(candidato))) {
        slug = candidato;
        break;
      }
    }
  }
  await mkdir(SKILLS_DIR, { recursive: true });
  const registro = {
    ...item,
    slug,
    criadoEm: existente?.criadoEm || agora,
    atualizadoEm: agora,
  };
  await writeFile(caminhoJson(slug), JSON.stringify(registro, null, 2), "utf8");
  const md = habilidadeMarkdown(registro, { criadoEm: registro.criadoEm });
  await mkdir(dirname(caminhoMarkdown(slug)), { recursive: true });
  await writeFile(caminhoMarkdown(slug), md, "utf8");
  return registro;
}

/**
 * Handler das rotas /skills*. Devolve true se a rota foi tratada.
 * Autenticado pelo token da extensão (isAuthorized já validado no launcher).
 */
export async function handleSkillRoutes(req, res, url, { isAuthorized, allowedOrigin }) {
  const path = url.pathname;

  if (path !== "/skills" && !path.startsWith("/skills/")) return false;

  // OPTIONS: launcher já responde antes, mas por segurança responde aqui também.
  if (req.method === "OPTIONS") {
    sendJsonResponse(res, 204, {}, allowedOrigin);
    return true;
  }

  if (!isAuthorized(req)) {
    sendJsonResponse(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
    return true;
  }

  /* GET /skills — lista o acervo do Mestre. */
  if (path === "/skills" && req.method === "GET") {
    try {
      if (!existsSync(SKILLS_DIR)) {
        return sendJsonResponse(res, 200, { total: 0, habilidades: [] }, allowedOrigin);
      }
      const arquivos = (await readdir(SKILLS_DIR)).filter((f) => f.endsWith(".json")).sort();
      const habilidades = [];
      for (const arquivo of arquivos) {
        try {
          habilidades.push(JSON.parse(await readFile(join(SKILLS_DIR, arquivo), "utf8")));
        } catch {
          /* arquivo corrompido: pula */
        }
      }
      return sendJsonResponse(res, 200, { total: habilidades.length, habilidades }, allowedOrigin);
    } catch (erro) {
      return sendJsonResponse(res, 500, { error: erro.message }, allowedOrigin);
    }
  }

  /* POST /skills/salvar — grava lote de habilidades (corpo {habilidades:[...]}). */
  if (path === "/skills/salvar" && req.method === "POST") {
    const limite = 64 * 1024;
    let bruto;
    try {
      const corpo = await readBody(req, limite);
      bruto = Array.isArray(corpo.habilidades) ? corpo.habilidades : [corpo.habilidade || corpo];
    } catch (erro) {
      return sendJsonResponse(res, 400, { error: erro.message }, allowedOrigin);
    }
    if (!bruto.length || bruto.length > LIMITE_LOTE) {
      return sendJsonResponse(res, 400, { error: `Envie de 1 a ${LIMITE_LOTE} habilidades.` }, allowedOrigin);
    }
    const agora = new Date().toISOString();
    const salvas = [];
    for (const bruta of bruto) {
      const item = normalizarHabilidade(bruta);
      if (!item) continue;
      try {
        salvas.push(await salvarNoDisco(item, agora));
      } catch (erro) {
        return sendJsonResponse(res, 500, { error: `Falha ao salvar "${item.nome}": ${erro.message}` }, allowedOrigin);
      }
    }
    try {
      await auditLog(AuditLevel.INFO, "skill-salva", { quantidade: salvas.length, slugs: salvas.map((h) => h.slug) }, "browser-extension");
    } catch {
      /* auditoria nunca deve quebrar o salvamento */
    }
    return sendJsonResponse(res, 201, { ok: true, total: salvas.length, habilidades: salvas }, allowedOrigin);
  }

  /* GET /skills/:slug.json — lê uma habilidade completa. */
  const leitura = path.match(/^\/skills\/([a-z0-9-]+)(\.json)?$/);
  if (leitura && req.method === "GET") {
    const slug = leitura[1];
    try {
      const registro = JSON.parse(await readFile(caminhoJson(slug), "utf8"));
      return sendJsonResponse(res, 200, registro, allowedOrigin);
    } catch {
      return sendJsonResponse(res, 404, { error: "Habilidade não encontrada." }, allowedOrigin);
    }
  }

  /* DELETE /skills/:slug — remove JSON + pasta SKILL.md. */
  if (leitura && req.method === "DELETE") {
    const slug = leitura[1];
    let removidos = [];
    for (const caminho of [caminhoJson(slug), caminhoMarkdown(slug)]) {
      try {
        await stat(caminho);
        await unlink(caminho);
        removidos.push(caminho);
      } catch {
        /* inexistente: ok */
      }
    }
    try {
      await auditLog(AuditLevel.INFO, "skill-removida", { slug }, "browser-extension");
    } catch {
      /* auditoria não bloqueia */
    }
    return sendJsonResponse(res, 200, { ok: removidos.length > 0, removidos }, allowedOrigin);
  }

  sendJsonResponse(res, 404, { error: "Rota de habilidades desconhecida." }, allowedOrigin);
  return true;
}

/* Cria a pasta na inicialização (falha silenciosa se sem permissão). */
try {
  mkdirSync(SKILLS_DIR, { recursive: true });
} catch {
  /* criada sob demanda no primeiro salvamento */
}
