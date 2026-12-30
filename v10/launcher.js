#!/usr/bin/env node
// Mestre do PC V10 - Launcher Node.js (autônomo)
// Porta 7777. Executa PowerShell localmente com jobs, proxy Ollama com streaming
// e endpoint /status com métricas do sistema para o dashboard.
// V10.1: suporta operações parametrizadas via {id, params} e templates seguros.

import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile, mkdir } from "node:fs/promises";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, extname, join, resolve, sep } from "node:path";
import { checkPromptInjection } from "../mcp-server/security.js";
import { auditLog, AuditLevel } from "../mcp-server/audit-logger.js";
import { handleApiRoute } from "./chat-integrado/api-routes.js";
import { handleUserLibraryRoutes } from "./chat-integrado/user-library-routes.js";
import { handleHardwareRoutes } from "./hardware-routes.js";
import { loadOperationRegistry, clearOperationRegistryCache } from "./operation-registry.js";
import { loadUsageCounts, recordOperationRun } from "./operation-usage.js";
import { envolverComando, resultadoDoCodigo, RESULTADO, LIMITE_LINHA_COMANDO } from "./ps-job.js";
import { handleMemoryRoutes } from "./memory-routes.js";
import { handleSkillRoutes } from "./skill-routes.js";
import { handleBridgeRoutes } from "./bridge-routes.js";
import { handleOperationRoutes } from "./operation-routes.js";
import { handleSoulRoutes } from "./soul-routes.js";
import { handleComputerUseRoutes } from "./computer-use-routes.js";
import { handleProviderRoutes } from "./providers-routes.js";
import { handleReaRoutes } from "./rea-routes.js";
import { handleDshRoutes } from "./dsh-routes.js";
import { handleOpenCodeRoutes } from "./opencode-routes.js";
import { context as buildMemoryContext } from "./memory-manager.js";
import { handleMcpHttpEndpoint } from "./chat-integrado/grokbot-bridge.js";
import { isAllowedWebOrigin, isNppOrigin, isTrustedClientOrigin, parseExtraOrigins } from "./security/origin-policy.js";
import { createSessionToken, sameToken, shouldInjectSession, injectSessionBootstrap } from "./security/session-gate.js";
import { createApprovalStore } from "./security/approvals.js";
import { criarModoLivre } from "./security/modo-livre.js";
import { precisaUac, comandoComUac } from "./elevacao.js";
import { silenciarInstalacao } from "./instalacao-silenciosa.js";
import { criarAdminAuth, tokenDoCookie, cookieSessao, cookieSairSessao } from "./security/admin-auth.js";
import { launchConfirmedTerminal, mensagemFalhaAgentesCli, resolveShell } from "./terminal-launch.js";
import { isLocalMcpEnabled, validateLocalMcpToken, ensureLocalMcpToken, isLegacyMcpAllowed } from "../mcp-server/auth/local-token.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_VERSION = JSON.parse(readFileSync(join(__dirname, "package.json"), "utf8")).version;
let LOCAL_MODEL_CATALOG = { models: [] };
try {
  LOCAL_MODEL_CATALOG = JSON.parse(readFileSync(join(__dirname, "local-model-catalog.json"), "utf8"));
} catch (error) {
  console.warn(`[launcher] Catálogo de modelos locais indisponível (${error.message}); pulls pelo catálogo desativados.`);
}
const LOCAL_MODEL_PULL_ALLOWLIST = new Set((LOCAL_MODEL_CATALOG.models || []).map((entry) => entry.model));
const PORT = process.env.MPC_PORT ? Number(process.env.MPC_PORT) : 7777;
const HOST = process.env.MPC_HOST || "127.0.0.1";
if (HOST !== "127.0.0.1") {
  throw new Error("MPC_HOST deve ser 127.0.0.1; o launcher não aceita exposição em rede.");
}
const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const BASE_URL = `http://${HOST}:${PORT}`;
const SESSION_TOKEN = createSessionToken();
const APPROVAL_TTL_MS = Math.min(120_000, Math.max(1, Number(process.env.MESTRE_APPROVAL_TTL_MS || 120_000)));
const approvals = createApprovalStore({ ttlMs: APPROVAL_TTL_MS });
const PROJECT_DIR = join(__dirname, "..");
// Login do administrador (dono): exigido para ligar o Modo Livre, aprovar comandos,
// alterar a whitelist e usar o Desktop Commander pelo painel.
const adminAuth = criarAdminAuth({ arquivo: process.env.MESTRE_ADMIN_FILE || join(PROJECT_DIR, "data", "admin.json") });
const ADMIN_TTL_SEG = 8 * 60 * 60;
/**
 * Token da extensão do navegador. Prioridade: variável de ambiente
 * MESTRE_EXTENSION_TOKEN; se ausente, gera um token seguro na primeira execução
 * e persiste em data/extension-token.json (reutilizado em reinícios). O painel
 * (mesma sessão da própria origem) pode exibir via GET /extension-token.
 */
const EXTENSION_TOKEN_FILE = join(__dirname, "data", "extension-token.json");
function loadGeneratedExtensionToken() {
  try {
    const salvo = JSON.parse(readFileSync(EXTENSION_TOKEN_FILE, "utf8"));
    if (typeof salvo?.token === "string" && /^[a-f0-9]{48}$/i.test(salvo.token)) return salvo.token;
  } catch { /* primeira execução ou arquivo corrompido: gera novo */ }
  const token = randomBytes(24).toString("hex");
  try {
    mkdirSync(join(__dirname, "data"), { recursive: true });
    writeFileSync(EXTENSION_TOKEN_FILE, JSON.stringify({ token, criado_em: new Date().toISOString() }, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  } catch { /* sem arquivo, token vive só nesta execução */ }
  return token;
}
const EXTENSION_TOKEN_SOURCE = process.env.MESTRE_EXTENSION_TOKEN ? "env" : "gerado";
const EXTENSION_TOKEN = process.env.MESTRE_EXTENSION_TOKEN || loadGeneratedExtensionToken();
/**
 * Cofre das opções da extensão: backup de chrome.storage.local em data/, para
 * restauração quando o Chrome esvazia o storage do perfil (reset, extensão
 * reinstalada, limpeza agressiva). Leitura e gravação restritas às origens da
 * extensão em loopback direto, SEM exigir o token — pois restaurar o token é
 * justamente o objetivo deste cofre.
 */
const CHROME_OPTIONS_VAULT_FILE = join(__dirname, "data", "chrome-settings-backup.json");
const CHROME_OPTIONS_CHAVES = [
  "launcherUrl", "extensionToken", "analysisModel", "allowPageAnalysis",
  "skillsAutoSave", "usarDecisaoAuto", "decisionModel", "embeddingModel",
  "memoriaAutoConsolidar", "virustotalApiKey",
];
function sanitizeChromeOptions(bruto) {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null;
  const limpo = {};
  for (const chave of CHROME_OPTIONS_CHAVES) {
    const valor = bruto[chave];
    if (typeof valor === "string" && valor.length <= 4096) limpo[chave] = valor;
    else if (typeof valor === "boolean") limpo[chave] = valor;
  }
  return Object.keys(limpo).length ? limpo : null;
}
function readChromeOptionsVault() {
  try { return sanitizeChromeOptions(JSON.parse(readFileSync(CHROME_OPTIONS_VAULT_FILE, "utf8"))); }
  catch { return null; }
}
function writeChromeOptionsVault(bruto) {
  const limpo = sanitizeChromeOptions(bruto);
  if (!limpo) return false;
  mkdirSync(join(__dirname, "data"), { recursive: true });
  const tmp = CHROME_OPTIONS_VAULT_FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify({ ...limpo, atualizado_em: new Date().toISOString() }, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, CHROME_OPTIONS_VAULT_FILE);
  return true;
}
/** ID deterministico de extensao Chrome/Edge a partir da chave publica do manifest. */
function extensionIdFromKey(base64Key) {
  const der = Buffer.from(String(base64Key || ""), "base64");
  if (!der.length) return "";
  const hex = createHash("sha256").update(der).digest("hex").slice(0, 32);
  return hex.replace(/[0-9a-f]/g, (c) => "abcdefghijklmnop"[parseInt(c, 16)]);
}

/**
 * Origens da extensao, em uniao (nunca interseccao):
 *  1. MESTRE_EXTENSION_ORIGINS (override manual, aceita "/*" no fim);
 *  2. data/extension-origins.json ({"origins": [...]}) — util para o
 *     moz-extension://<uuid> do Firefox, que muda por perfil;
 *  3. ID fixo derivado de browser-extension/manifest.json ("key").
 * Sem (3) o ID do Chrome muda quando a pasta/ZIP muda de lugar e o fetch da
 * extensao passa a ser bloqueado por CORS (Access-Control-Allow-Origin cai
 * para BASE_URL).
 */
function loadExtensionOrigins() {
  const doEnv = (process.env.MESTRE_EXTENSION_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  let doArquivo = [];
  try {
    const lido = JSON.parse(readFileSync(join(__dirname, "data", "extension-origins.json"), "utf8"));
    const lista = Array.isArray(lido) ? lido : (lido?.origins || []);
    doArquivo = lista.map((s) => String(s).trim()).filter(Boolean);
  } catch { /* arquivo opcional */ }
  let doManifesto = [];
  try {
    const chave = JSON.parse(readFileSync(join(__dirname, "..", "browser-extension", "manifest.json"), "utf8"))?.key;
    const id = extensionIdFromKey(chave);
    if (id) doManifesto = [`chrome-extension://${id}`];
  } catch { /* sem manifest: segue com env/arquivo */ }
  return [...new Set([...doEnv, ...doArquivo, ...doManifesto])];
}
const EXTENSION_ORIGINS = loadExtensionOrigins();
const NPP_TOKEN = process.env.MESTRE_NPP_TOKEN || "";
const MAX_CONCURRENT_JOBS = 3;
const JOB_TIMEOUT_MS = 15 * 60 * 1000;
const JOB_RETENTION_MS = 30 * 60 * 1000;
const MAX_CMD_LENGTH = 32768;
// Agentes CLI do menu (mesmos ids do catálogo em scripts/cli-agents.ps1).
// Instalar existe e é explícito: só dispara por clique do painel, abrindo o terminal com o comando oficial.
const CLI_AGENT_IDS = ["claude","opencode","codex","gemini","qwen","aider","copilot","cursor","grok","dsh","hermes","goose","kilo","cline","crush","pi","antigravity","ori","openhands","interpreter","continue","plandex","kimi","gptme","kiro","amp","droid","omp"];
let cliAgentsCache = { at: 0, data: null };
// Ordem: MESTRE_PWSH_PATH real, MSI em Program Files\PowerShell\7, pacote da
// Store (listagem ou Get-AppxPackage em cache), atalho do usuário só nesta
// consulta com stdio encadeado, Windows PowerShell 5.1 por último.
function pwshFs() {
  return {
    exists: existsSync,
    statSize(file) {
      try { return statSync(file).size; } catch { return undefined; }
    },
    readdir(dir) {
      return readdirSync(dir);
    },
    execFileSync(file, args, opts) {
      const result = spawnSync(file, args, {
        encoding: "utf8",
        windowsHide: true,
        timeout: opts?.timeout ?? 20000,
      });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error((result.stderr || "").trim() || "powershell.exe recusou a consulta do pacote");
      return result.stdout || "";
    },
  };
}

function resolvePwsh() {
  return resolveShell(process.env, pwshFs(), { allowAlias: true });
}

// ===== Modo Livre — execução de comandos fora da whitelist =====
// Opt-in e reversível: começa desligado a cada início e só liga pelo painel, com
// login, ou por um pedido da IA que o dono aprovou. Quando ligado, /run-free aceita
// qualquer comando PowerShell (sem checar allowed-operations.json) e o chat
// pula o modal de confirmação. Cada execução é logada em nível SECURITY.
const modoLivre = criarModoLivre({ ttlMs: process.env.MESTRE_MODO_LIVRE_TTL_MS });
if (process.env.MESTRE_MODO_LIVRE === "1") {
  console.warn("[MODO-LIVRE] MESTRE_MODO_LIVRE=1 não liga mais o Modo Livre na inicialização. Ligue pelo painel, com login de administrador.");
}

// Melhor esforço, não é fronteira de segurança. Alias (ri), concatenação,
// Invoke-Expression e codificação passam desta regex. A fronteira é a
// confirmação humana: Modo Livre só liga no painel, e cada comando livre
// pedido pela IA exige um clique em Permitir, de uso único.
function isCriticalFreeCommand(cmd) {
  return /\b(Remove-Item|rm|rmdir|del|Format-Volume|Clear-Disk|Remove-Partition|Stop-Computer|Restart-Computer|shutdown|bcdedit|cipher)\b/i.test(cmd);
}

// Constrói environment limpo para spawn do PowerShell 5.1, removendo caminhos
// do PS 7 (MSIX) que poluem PSModulePath e quebram módulos como Microsoft.PowerShell.Security
function cleanPSEnv(extra = {}) {
  const psModulePath = [
    join(process.env.USERPROFILE || "", "OneDrive", "Documents", "WindowsPowerShell", "Modules"),
    process.env.ProgramFiles ? join(process.env.ProgramFiles, "WindowsPowerShell", "Modules") : "",
    process.env.SystemRoot ? join(process.env.SystemRoot, "system32", "WindowsPowerShell", "v1.0", "Modules") : "",
  ].filter(Boolean).join(";");
  return { ...process.env, PSModulePath: psModulePath, ...extra };
}

// O /ping reportava admin:false fixo, entao a interface mostrava "sem elevacao"
// mesmo com o launcher rodando como Administrador. `net session` só responde 0
// para conta elevada — é a checagem clássica no Windows. Roda uma vez no boot e
// fica em cache; o estado de elevação não muda durante a vida do processo.
let isElevated = false;
// `net session` sozinho dá falso "sem admin" quando o serviço Servidor
// (LanmanServer) está parado. Primeiro olha o nível de integridade do token
// (High = S-1-16-12288, System = S-1-16-16384); se o whoami falhar, cai no net session.
function detectarElevacao() {
  return new Promise((resolve) => {
    const viaNetSession = () => {
      try {
        const p = spawn("net", ["session"], { windowsHide: true, stdio: "ignore" });
        p.on("close", (code) => resolve(code === 0));
        p.on("error", () => resolve(false));
      } catch { resolve(false); }
    };
    try {
      const w = spawn("whoami", ["/groups"], { windowsHide: true });
      let saida = "";
      w.stdout.on("data", (d) => (saida += d.toString()));
      w.on("close", (code) => {
        if (code === 0 && saida) return resolve(/S-1-16-(12288|16384)\b/.test(saida));
        viaNetSession();
      });
      w.on("error", viaNetSession);
    } catch { viaNetSession(); }
  });
}

// Operação marcada com requerAdmin no catálogo: com o launcher sem admin (o
// normal), runPowerShell abre uma janela com UAC só para ela (v10/elevacao.js).
// Antes ela era recusada aqui e o usuário precisava subir o launcher inteiro
// como administrador, o que dava admin a qualquer programa que conseguisse o
// token de sessão.

let registry = await loadOperationRegistry(join(__dirname, "allowed-operations.json"));
loadUsageCounts();
let allowedOperations = registry.operations;
let allowedTemplates = registry.templates;
function applyRegistryRefs() {
  allowedOperations = registry.operations;
  allowedTemplates = registry.templates;
}
applyRegistryRefs();
// Recarrega a whitelist do disco após edições feitas pela UI de gestão
// (/gerenciar-comandos.html). Sem isto, o launcher manteria a cópia antiga em memória.
async function reloadRegistry() {
  clearOperationRegistryCache();
  registry = await loadOperationRegistry(join(__dirname, "allowed-operations.json"));
  applyRegistryRefs();
  return registry;
}

const jobs = new Map();

const CORS_ALLOW_HEADERS = "Content-Type, X-Mestre-Client, X-Mestre-Extension-Token, X-Mestre-Npp-Token, X-Mestre-Mobile-Token, X-Mestre-Session";

function mobileExtraOrigins() {
  return parseExtraOrigins(process.env.MESTRE_MOBILE_ORIGINS || "");
}

function headerValue(req, name) {
  const value = req.headers?.[name];
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean).join(",");
  return typeof value === "string" ? value.trim() : "";
}

function isProxiedClient(req) {
  return Boolean(headerValue(req, "x-forwarded-for") || headerValue(req, "cf-connecting-ip"));
}

function isDirectLoopback(req) {
  if (isProxiedClient(req)) return false;
  const remote = req.socket?.remoteAddress || "";
  return remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
}

function crossOriginMobileTokenOk(req) {
  const expected = process.env.MESTRE_MOBILE_TOKEN || "";
  const origin = req.headers.origin || "";
  const sameLauncher = !origin || isAllowedWebOrigin(origin, BASE_URL);
  // O Desktop local entra direto em 127.0.0.1, sem proxy. Túnel e proxy
  // (x-forwarded-for / cf-connecting-ip) ou um socket que não é loopback
  // precisam do token, mesmo sem Origin ou com a origem do próprio launcher.
  if (sameLauncher && isDirectLoopback(req)) return true;
  // Fail-closed: sem MESTRE_MOBILE_TOKEN, nada que não seja loopback direto
  // passa. Antes, com MPC_HOST=0.0.0.0 e sem token, qualquer máquina da rede
  // chamava /run só mandando X-Mestre-Client: v10-web e omitindo o Origin.
  if (!expected) return false;
  return sameToken(req.headers["x-mestre-mobile-token"] || "", expected);
}

function cors(res, origin = BASE_URL) {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", CORS_ALLOW_HEADERS);
  res.setHeader("Vary", "Origin");
}

// Encerra o PowerShell do job e os filhos dele (pwsh, winget...). Só kill()
// deixava netos vivos depois do /shutdown.
function killProcessTree(child) {
  if (!child?.pid) return;
  if (process.platform === "win32") {
    try {
      spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 5000 });
      return;
    } catch { /* cai no kill() */ }
  }
  try { child.kill(); } catch { /* processo já saiu */ }
}

function isExtensionOrigin(origin) {
  if (!origin) return false;
  return EXTENSION_ORIGINS.some((allowed) => allowed === origin || (allowed.endsWith("/*") && origin.startsWith(allowed.slice(0, -1))));
}

// Fail-closed: o cliente "mcp" sempre exige token. Se o .env.local ainda não
// tem MESTRE_LOCAL_MCP_TOKEN, o launcher gera um na inicialização e grava lá
// (o MCP server lê o mesmo arquivo). O modo legado sem token só existe com
// MESTRE_ALLOW_LEGACY_MCP=1, como saída de emergência.
try {
  const mcpToken = await ensureLocalMcpToken();
  if (mcpToken.status === "created") {
    console.log(`[SEGURANÇA] MESTRE_LOCAL_MCP_TOKEN gerado em ${mcpToken.path}. Reinicie o MCP server para ele usar o token.`);
    try { auditLog(AuditLevel.SECURITY, "mcp-token-gerado", { path: mcpToken.path }); } catch { /* segue */ }
  } else if (mcpToken.status === "legacy") {
    console.warn("[SEGURANÇA] MESTRE_ALLOW_LEGACY_MCP=1: cliente 'mcp' aceito sem token. Use só em emergência.");
  }
} catch (e) {
  console.error(`[SEGURANÇA] Não foi possível gerar MESTRE_LOCAL_MCP_TOKEN (${e.message}). O cliente 'mcp' ficará bloqueado até o token ser configurado.`);
}

let _mcpTokenWarned = false;
function warnMcpSemToken() {
  if (_mcpTokenWarned) return;
  _mcpTokenWarned = true;
  try {
    auditLog(AuditLevel.SECURITY, "mcp-sem-token", {
      msg: "Cliente 'mcp' autenticado sem token via MESTRE_ALLOW_LEGACY_MCP=1 (modo legado inseguro).",
    });
  } catch { /* auditLog indisponível: segue */ }
  console.warn("[SEGURANÇA] Cliente 'mcp' aceito sem token (MESTRE_ALLOW_LEGACY_MCP=1).");
}

// /mcp (Streamable HTTP): todo POST exige o token local, aceito em
// X-Mestre-Mcp-Token ou Authorization: Bearer. Sem token configurado é
// fail-closed; o modo legado (MESTRE_ALLOW_LEGACY_MCP=1) só vale para
// chamadas diretas do próprio PC, sem origin de navegador.
function isMcpHttpAuthorized(req) {
  const origin = req.headers.origin || "";
  if (origin && !isAllowedWebOrigin(origin, BASE_URL)) return false;
  if (isLocalMcpEnabled()) {
    const bearer = headerValue(req, "authorization").replace(/^Bearer\s+/i, "");
    const token = headerValue(req, "x-mestre-mcp-token") || bearer;
    return validateLocalMcpToken(token).valid;
  }
  if (!isLegacyMcpAllowed()) return false;
  warnMcpSemToken();
  return !origin && isDirectLoopback(req);
}

function loopbackDashboard(req) {
  if (!isDirectLoopback(req)) return false;
  const origin = headerValue(req, "origin");
  return !origin || isAllowedWebOrigin(origin, BASE_URL);
}

/** Sessão de administrador válida (cookie HttpOnly emitido por /admin/login). */
function adminLogado(req) {
  return adminAuth.verificar(tokenDoCookie(req.headers.cookie || ""));
}

/** Responde 401 e devolve false quando não há login de administrador. */
function exigirAdmin(req, res, allowedOrigin) {
  if (adminLogado(req)) return true;
  const reason = "Entre como administrador para continuar.";
  sendJson(res, 401, { success: false, state: "admin_login_required", reason, error: reason }, allowedOrigin);
  return false;
}

/**
 * Ação só do dono: painel deste computador, com login de administrador. Token de
 * IA, extensão, Notepad++ ou celular não basta. Chame depois de isAuthorized(),
 * que confere o token de sessão. Responde e devolve false quando não pode.
 */
function exigirPainelAdmin(req, res, allowedOrigin) {
  if (headerValue(req, "x-mestre-client") === "v10-web" && loopbackDashboard(req)) {
    return exigirAdmin(req, res, allowedOrigin);
  }
  const reason = "Disponível só no painel deste computador, com login de administrador.";
  sendJson(res, 403, { success: false, state: "forbidden", reason, error: reason }, allowedOrigin);
  return false;
}

function isAuthorized(req) {
  const origin = req.headers.origin || "";
  const client = req.headers["x-mestre-client"] || "";

  // v10-web: UI desktop no launcher ou em origem remota explicitamente confiável.
  // No loopback da própria origem, o header X-Mestre-Client sozinho não basta:
  // qualquer processo local consegue enviá-lo. Exige o token de sessão desta execução.
  if (client === "v10-web") {
    if (!crossOriginMobileTokenOk(req)) return false;
    const originOk = isAllowedWebOrigin(origin, BASE_URL) || isTrustedClientOrigin(origin, mobileExtraOrigins());
    if (!originOk) return false;
    if (loopbackDashboard(req)) return sameToken(headerValue(req, "x-mestre-session"), SESSION_TOKEN);
    return true;
  }

  // MCP local: sempre exige o token (fail-closed). Nunca aceita origin externa.
  // Sem token configurado, só passa com opt-in explícito do modo legado.
  if (client === "mcp") {
    if (origin && !isAllowedWebOrigin(origin, BASE_URL)) return false;
    if (isLocalMcpEnabled()) {
      return validateLocalMcpToken(req.headers["x-mestre-mcp-token"]).valid;
    }
    if (!isLegacyMcpAllowed()) return false;
    warnMcpSemToken();
    return !origin;
  }

  // Extensão requer token e origem na allowlist
  if (EXTENSION_TOKEN && client === "browser-extension" && sameToken(headerValue(req, "x-mestre-extension-token"), EXTENSION_TOKEN)) {
    return !origin || isExtensionOrigin(origin);
  }
  
  // Notepad++ requer token e origem local
  if (NPP_TOKEN && client === "notepad-plus-plus" && sameToken(headerValue(req, "x-mestre-npp-token"), NPP_TOKEN)) {
    return isNppOrigin(origin);
  }
  
  return false;
}

function getRunningJobCount() {
  return [...jobs.values()].filter((j) => j.state === "running").length;
}

function getAllowedOrigin(req) {
  const origin = req.headers.origin || "";
  if (!origin) return BASE_URL;
  if (isAllowedWebOrigin(origin, BASE_URL)) return origin;
  if (isTrustedClientOrigin(origin, mobileExtraOrigins())) return origin;
  if (isExtensionOrigin(origin)) return origin;
  if (isNppOrigin(origin)) return origin;
  return BASE_URL;
}

function sendHtml(res, req, html, headers) {
  const inject = shouldInjectSession(req.headers, BASE_URL, { directLoopback: isDirectLoopback(req) });
  const body = inject ? injectSessionBootstrap(html, SESSION_TOKEN) : html;
  // HTML com token não pode ficar em cache intermediário nem do navegador.
  res.writeHead(200, inject ? { ...headers, "Cache-Control": "no-store" } : headers);
  res.end(body);
}

function runApprovalArgs(resolved, body) {
  const params = body?.params && typeof body.params === "object" && !Array.isArray(body.params) ? body.params : {};
  return { id: resolved.id, params };
}

/**
 * Aprovação humana de uso único. Sem approvalId, abre o pedido e devolve o estado
 * "pending"; com ele, consome. Só { ok: true } libera a execução.
 */
function usarAprovacao({ action, args, approvalId, requester }) {
  if (!approvalId) {
    const pedido = approvals.request({ action, args, requester });
    return { ok: false, state: "pending", approvalId: pedido.approvalId, expiresAt: pedido.expiresAt };
  }
  const uso = approvals.consume(approvalId, action, args);
  return uso.ok ? { ok: true } : { ok: false, state: "confirmation_required", reason: uso.reason };
}

/** Regra das operações destrutivas pedidas fora do painel: a mesma no /run e no /mcp. */
function aprovarDestrutiva(resolved, body, requester) {
  return usarAprovacao({ action: "run", args: runApprovalArgs(resolved, body), approvalId: body?.approvalId, requester });
}

// Acima disto o pedido não cabe no cartão, e ninguém deve aprovar o que não consegue ler.
const MAX_APROVACAO_CHARS = 8192;

/**
 * O Desktop Commander lê, grava e executa em todo o PC. Quem libera é o dono: no
 * painel, com login; para a IA, com aprovação presa à ferramenta e aos argumentos.
 * O __confirm do corpo só diz que a tela perguntou; sozinho, não libera nada.
 * Devolve { confirmado } ou null, quando já respondeu a recusa.
 */
function autorizarDesktopCommander(req, res, allowedOrigin, ferramenta, corpo) {
  const { __confirm, __approvalId: approvalId, ...argumentos } = corpo;
  if (headerValue(req, "x-mestre-client") !== "mcp") {
    return exigirPainelAdmin(req, res, allowedOrigin) ? { confirmado: __confirm === true } : null;
  }
  const args = { ferramenta, argumentos };
  if (JSON.stringify(args).length > MAX_APROVACAO_CHARS) {
    sendJson(res, 413, { success: false, error: "Argumentos grandes demais para uma aprovação pela tela." }, allowedOrigin);
    return null;
  }
  const aprovacao = usarAprovacao({ action: "desktop_commander", args, approvalId, requester: "mcp" });
  if (aprovacao.ok) return { confirmado: true };
  if (aprovacao.state === "pending") {
    sendJson(res, 409, {
      success: false, state: "pending", approvalId: aprovacao.approvalId, expiresAt: aprovacao.expiresAt,
      mensagem: "Aguardando aprovação no painel. Depois do Permitir, repita o pedido com __approvalId.",
    }, allowedOrigin);
  } else {
    sendJson(res, 403, { success: false, state: aprovacao.state, error: aprovacao.reason }, allowedOrigin);
  }
  return null;
}

function sendJson(res, status, data, allowOrigin = BASE_URL) {
  // Guarda de estabilidade: rota que já respondeu e depois lançou erro chega ao
  // catch geral, que tentava escrever headers de novo (ERR_HTTP_HEADERS_SENT
  // derrubava o launcher inteiro). Se os headers já saíram, encerra e segue.
  if (res.headersSent) {
    try { res.end(); } catch { /* conexão já encerrada */ }
    return;
  }
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": CORS_ALLOW_HEADERS,
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let buf = "";
    req.on("data", (c) => {
      buf += c;
      if (Buffer.byteLength(buf, "utf8") > maxBytes) {
        reject(new Error("Corpo da requisição excede o limite permitido."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(buf || "{}")); }
      catch { reject(new Error("JSON inválido.")); }
    });
    req.on("error", reject);
  });
}

// Resolve uma requisição de execução para um comando final seguro.
// Delega ao OperationRegistry, que é a fonte única de verdade.
function resolveCommand(body) {
  return registry.resolve(body, { maxCmdLength: MAX_CMD_LENGTH });
}

// Guard do chat: roda a heurística de prompt injection sobre a última mensagem
// do usuário. Só bloqueia em "malicioso"; "suspeito" passa e é apenas logado.
function guardChatInjection(body) {
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const lastUser = [...messages].reverse().find((m) => m?.role === "user");
  if (!lastUser || typeof lastUser.content !== "string") return null;
  const verdict = checkPromptInjection(lastUser.content);
  if (verdict.classification === "malicioso") {
    console.warn(`[guard] Chat bloqueado por prompt injection (score ${verdict.score.toFixed(2)}).`);
    return {
      error: "Mensagem bloqueada: padrão de prompt injection detectado.",
      classification: verdict.classification,
      score: verdict.score,
      details: verdict.details,
    };
  }
  if (verdict.classification === "suspeito") {
    console.warn(`[guard] Chat suspeito (score ${verdict.score.toFixed(2)}).`);
  }
  return null;
}

// Classifica um comando contra a whitelist sem executar. Base do /classify.
function classifyCommand(body) {
  const resolved = resolveCommand(body);
  if (resolved.error) {
    return { allowed: false, destructive: false, reason: resolved.error };
  }
  const meta = registry.getById(resolved.id) || {};
  return {
    allowed: true,
    destructive: !!resolved.destructive,
    id: resolved.id || "",
    title: meta.title || "",
    category: meta.category || "",
    requerAdmin: meta.requerAdmin === true,
    cmd: resolved.cmd,
  };
}

// Executa PowerShell e devolve o id do job. Output é acumulado em job.output (ao vivo).
function runPowerShell(cmd, meta = {}) {
  const id = randomUUID();
  const job = {
    id,
    state: "running",
    output: "",
    exitCode: null,
    success: null,
    startedAt: Date.now(),
    operationId: meta.id || null,
    destructive: meta.destructive || false,
    resultado: null,
  };
  jobs.set(id, job);
  // Só as operações de admin-tools.ps1 (elevado: true no catálogo) e as
  // requerAdmin que passam pelo UAC podem terminar como "aberto em janela de
  // administrador".
  const op = meta.id ? registry.getById(meta.id) : null;
  // requerAdmin com o launcher sem admin: pede o UAC só para esta operação.
  const viaUac = precisaUac(op, isElevated);
  const elevado = viaUac || op?.elevado === true;
  // Instalações (winget) rodam sem janela de instalador; o resto segue igual.
  const cmdExec = silenciarInstalacao(cmd);
  const comando = envolverComando(viaUac ? comandoComUac(cmdExec, op.title || op.id) : cmdExec);
  if (comando.length > LIMITE_LINHA_COMANDO) {
    job.state = "completed";
    job.exitCode = -1;
    job.success = false;
    job.resultado = RESULTADO.FALHOU;
    job.output = "[ERRO] Comando grande demais para a linha de comando do Windows.";
    job.completedAt = Date.now();
    return id;
  }
  const ps = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", comando], {
    windowsHide: true,
    env: cleanPSEnv({ MESTRE_PROJETO_PATH: PROJECT_DIR }),
  });
  // Referência usada por /shutdown para interromper comandos em andamento.
  job.child = ps;
  const timeout = setTimeout(() => {
    if (job.state === "running") {
      ps.kill();
      job.state = "timed_out";
      job.exitCode = -1;
      job.success = false;
      job.resultado = RESULTADO.TEMPO_ESGOTADO;
      job.output += "\n[ERRO] Timeout após 15 minutos.";
      job.completedAt = Date.now();
    }
  }, JOB_TIMEOUT_MS);
  timeout.unref();
  ps.stdout.setEncoding("utf8");
  ps.stderr.setEncoding("utf8");
  ps.stdout.on("data", (d) => (job.output += d));
  ps.stderr.on("data", (d) => (job.output += d));
  ps.on("close", (code) => {
    clearTimeout(timeout);
    if (job.state === "timed_out") return;
    job.state = "completed";
    job.exitCode = code;
    job.resultado = resultadoDoCodigo(code, { elevado });
    job.success = job.resultado === RESULTADO.OK;
    job.completedAt = Date.now();
  });
  ps.on("error", (e) => {
    clearTimeout(timeout);
    job.state = "completed";
    job.success = false;
    job.resultado = RESULTADO.FALHOU;
    job.output += `\n[ERRO] ${e.message}`;
    job.completedAt = Date.now();
  });
  return id;
}

// Proxy Ollama com streaming (NDJSON passado direto para o cliente).
async function proxyOllamaStream(path, req, res, allowOrigin = BASE_URL, maxBodyBytes = 2 * 1024 * 1024, guard = null) {
  const body = await readBody(req, maxBodyBytes);
  if (guard) {
    const blocked = guard(body);
    if (blocked) return sendJson(res, 400, blocked, allowOrigin);
  }
  // Memória unificada (sqlite): injeta contexto recuperado no /api/chat do Ollama.
  if (path === "/api/chat" && Array.isArray(body.messages)) {
    const lastUser = [...body.messages].reverse().find((message) => message?.role === "user");
    const query = typeof lastUser?.content === "string" ? lastUser.content : "";
    if (query) {
      const memoryContext = await buildMemoryContext({
        query,
        userId: body.memory?.userId || "default",
        projectId: body.memory?.projectId,
        agentId: body.memory?.agentId,
        sessionId: body.memory?.sessionId,
        maxChars: 4000,
      });
      if (memoryContext.text) {
        body.messages.splice(1, 0, { role: "system", content: memoryContext.text });
      }
    }
    delete body.memory;
  }
  let upstream;
  // Se o cliente desistir (Parar, troca de modelo, timeout), cancela também
  // a geração no Ollama — senão o runner fica ocupado e trava os próximos modelos.
  const upstreamAbort = new AbortController();
  const onClientClose = () => {
    if (!res.writableEnded) upstreamAbort.abort();
  };
  res.on("close", onClientClose);
  try {
    upstream = await fetch(OLLAMA_URL + path, {
      method: req.method,
      headers: { "Content-Type": "application/json" },
      body: req.method === "POST" ? JSON.stringify(body) : undefined,
      signal: upstreamAbort.signal,
    });
  } catch (e) {
    res.off("close", onClientClose);
    if (upstreamAbort.signal.aborted) return; // cliente já desconectou
    return sendJson(res, 502, { error: "Ollama offline: " + e.message }, allowOrigin);
  }
  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => "");
    res.off("close", onClientClose);
    return sendJson(res, upstream.status || 502, { error: text || "Ollama error" }, allowOrigin);
  }
  res.writeHead(upstream.status, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Access-Control-Allow-Origin": allowOrigin,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
  });
  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      res.write(value);
    }
  } catch (e) {
    // cliente desconectou ou erro de stream — ignora silenciosamente
  } finally {
    res.off("close", onClientClose);
    res.end();
  }
}

// Proxy Ollama simples (JSON único, ex: /api/tags).
async function proxyOllamaJson(path, res, allowOrigin = BASE_URL) {
  let upstream;
  try {
    upstream = await fetch(OLLAMA_URL + path, { signal: AbortSignal.timeout(5000) });
  } catch (e) {
    return sendJson(res, 502, { error: "Ollama offline", models: [] }, allowOrigin);
  }
  const text = await upstream.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { output: text }; }
  sendJson(res, upstream.status, data, allowOrigin);
}

// Proxy de embeddings (memória da extensão): POST {model, input:[...]} -> Ollama /api/embed.
// Só encaminha JSON do cliente autorizado; sem stream, para simplificar a leitura.
async function proxyOllamaEmbeddings(req, res, allowOrigin = BASE_URL) {
  let body;
  try {
    body = await readBody(req, 1024 * 1024);
  } catch (e) {
    return sendJson(res, 400, { error: e.message }, allowOrigin);
  }
  const input = Array.isArray(body?.input) ? body.input.filter((t) => typeof t === "string")
    : typeof body?.input === "string" ? [body.input] : null;
  if (!input || !input.length) {
    return sendJson(res, 400, { error: "Envie { model, input: [texto...] }." }, allowOrigin);
  }
  const modelo = typeof body.model === "string" && body.model.trim() ? body.model.trim() : "nomic-embed-text";
  let upstream;
  try {
    upstream = await fetch(OLLAMA_URL + "/api/embed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: modelo, input }),
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    return sendJson(res, 502, { error: "Ollama offline (não respondeu /api/embed)." }, allowOrigin);
  }
  const text = await upstream.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { error: (text || "").slice(0, 300) }; }
  sendJson(res, upstream.status, data, allowOrigin);
}

// ===== Notepad++ integration helpers =====
const NPP_ALLOWED_ACTIONS = new Set(["explain_code", "ask_ai", "suggest_cmd", "quick_diag", "search_web"]);

function isNppAuthorized(req) {
  const client = req.headers["x-mestre-client"] || "";
  const token = headerValue(req, "x-mestre-npp-token");
  return NPP_TOKEN && client === "notepad-plus-plus" && sameToken(token, NPP_TOKEN);
}

async function callOllamaChat(messages, allowOrigin = BASE_URL) {
  const model = process.env.OLLAMA_MODEL || "qwen2.5-coder:3b-instruct";
  const upstream = await fetch(OLLAMA_URL + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, stream: false, think: false, keep_alive: "10m" }),
    signal: AbortSignal.timeout(60000),
  });
  if (!upstream.ok) {
    const text = await upstream.text().catch(() => "");
    throw new Error("Ollama error HTTP " + upstream.status + ": " + text);
  }
  const data = await upstream.json();
  return data.message?.content || "";
}

// Execução pedida de dentro do launcher (MCP em HTTP e Notepad++). Destrutiva segue
// a regra do /run: sem aprovação, devolve o estado do pedido e não roda nada.
async function runAllowedOperation(operationId, params = {}, { approvalId, requester = "mcp" } = {}) {
  const op = registry.getById(operationId);
  if (!op) throw new Error("Operação não encontrada: " + operationId);
  const resolved = resolveCommand({ id: operationId, params });
  if (resolved.error) throw new Error(resolved.error);
  if (resolved.destructive) {
    const aprovacao = aprovarDestrutiva(resolved, { params, approvalId }, requester);
    if (!aprovacao.ok) return aprovacao;
  }
  recordOperationRun(operationId);
  const id = runPowerShell(resolved.cmd, { id: operationId, destructive: resolved.destructive });
  const output = await new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const job = jobs.get(id);
      if (!job) return;
      if (job.state === "completed") {
        clearInterval(timer);
        resolve(job.output || "");
      }
    }, 250);
    setTimeout(() => { clearInterval(timer); reject(new Error("Timeout ao aguardar operação")); }, 60000);
  });
  return { ok: true, output };
}

async function searchWebDuckDuckGo(query, maxResults = 5) {
  const limit = Math.min(Math.max(1, Math.floor(Number(maxResults) || 5)), 10);
  const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=br-pt`;
  const res = await fetch(searchUrl, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept-Language": "pt-BR,pt;q=0.9",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error("DuckDuckGo retornou HTTP " + res.status);
  const html = await res.text();
  if (html.includes("anomaly.js") || html.includes("challenge-form")) {
    throw new Error("DuckDuckGo bloqueou a requisição (anti-bot).");
  }
  const results = [];
  const blocks = html.split(/<div class="result[^"]*">/i).slice(1);
  for (const block of blocks.slice(0, limit)) {
    const titleMatch = block.match(/<a[^\u003e]*class="result__a"[^\u003e]*href="([^"]+)"[^\u003e]*>([\s\S]*?)<\/a>/i);
    const snippetMatch = block.match(/<a[^\u003e]*class="result__snippet"[^\u003e]*>([\s\S]*?)<\/a>/i);
    if (titleMatch) {
      let url = titleMatch[1];
      const uddg = url.match(/[?&]uddg=([^\u0026]+)/i);
      if (uddg) try { url = decodeURIComponent(uddg[1]); } catch {}
      results.push({
        title: stripTags(titleMatch[2]).trim(),
        url: url.trim(),
        snippet: snippetMatch ? stripTags(snippetMatch[1]).trim() : "",
      });
    }
  }
  return results;
}

function stripTags(html) {
  return html
    .replace(/<script\b[^\u003c]*(?:(?!<\/script>)<[^\u003c]*)*<\/script>/gi, "")
    .replace(/<style\b[^\u003c]*(?:(?!<\/style>)<[^\u003c]*)*<\/style>/gi, "")
    .replace(/<[^\u003e]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function handleNppAction(action, payload) {
  const text = (payload.text || "").slice(0, 8000);
  const language = (payload.language || "").slice(0, 64);
  switch (action) {
    case "explain_code": {
      const system = "Você é um assistente técnico. Explique o código ou texto fornecido de forma clara e objetiva em português.";
      const user = language ? `[${language}]\n${text}` : text;
      return await callOllamaChat([{ role: "system", content: system }, { role: "user", content: user }]);
    }
    case "ask_ai": {
      const question = (payload.question || "Responda sobre o texto/código fornecido.").slice(0, 2000);
      return await callOllamaChat([
        { role: "system", content: "Você é um assistente técnico. Responda em português com base no contexto fornecido." },
        { role: "user", content: `Contexto:\n${text}\n\nPergunta: ${question}` },
      ]);
    }
    case "suggest_cmd": {
      const prompt = `Dado o seguinte problema/descrição, sugira um comando do Mestre do PC (PowerShell/Windows) que ajudaria a resolver. Responda apenas com o comando e uma breve explicação em português.\n\n${text}`;
      return await callOllamaChat([{ role: "user", content: prompt }]);
    }
    case "quick_diag": {
      const relatorio = await runAllowedOperation("relatorio_rapido_do_pc", {}, { requester: "notepad-plus-plus" });
      if (!relatorio.ok) throw new Error("O relatório rápido está marcado como destrutivo e precisa de aprovação. Rode pelo painel.");
      return relatorio.output;
    }
    case "search_web": {
      const query = (payload.query || text || "").slice(0, 256);
      if (!query) throw new Error("Query vazia para busca na web.");
      const results = await searchWebDuckDuckGo(query, payload.max_results);
      if (!results.length) return "Nenhum resultado encontrado.";
      return results.map((r, i) => `${i + 1}. ${r.title}\n   URL: ${r.url}\n   ${r.snippet}`).join("\n\n");
    }
    default:
      throw new Error("Ação não suportada: " + action);
  }
}

// Métricas do sistema via PowerShell (para o dashboard V10).
// Cache de 5s + single-flight: cada poll da UI não paga spawn+WMI (~2-5s medidos).
// Timeout server-side: resposta nunca fica pendurada; PowerShell órfão é morto em 8s.
const SYSTEM_STATUS_TTL_MS = 5000;
const SYSTEM_STATUS_PS_TIMEOUT_MS = 8000;
const SYSTEM_STATUS_RESPONSE_TIMEOUT_MS = 10000;
const SYSTEM_STATUS_EMPTY = { cpu: 0, cpuCount: 0, ramFree: 0, ramTotal: 0, diskFree: 0, diskUsed: 0, uptimeSec: 0 };
let systemStatusCache = { data: null, at: 0 };
let systemStatusInflight = null;

function collectSystemStatus() {
  return new Promise((resolve) => {
    let out = "";
    const ps = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `
$os = Get-WmiObject Win32_OperatingSystem
$ramFree = [math]::Round($os.FreePhysicalMemory/1MB, 2)
$ramTotal = [math]::Round($os.TotalVisibleMemorySize/1MB, 2)
$cpu = (Get-WmiObject Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
$cpuCount = (Get-WmiObject Win32_ComputerSystem).NumberOfLogicalProcessors
$disk = Get-PSDrive C
$diskFree = [math]::Round($disk.Free/1GB, 2)
$diskUsed = [math]::Round($disk.Used/1GB, 2)
$boot = [Management.ManagementDateTimeConverter]::ToDateTime($os.LastBootUpTime)
$uptime = [int]((Get-Date) - $boot).TotalSeconds
@{cpu=[math]::Round($cpu,1);cpuCount=$cpuCount;ramFree=$ramFree;ramTotal=$ramTotal;diskFree=$diskFree;diskUsed=$diskUsed;uptimeSec=$uptime} | ConvertTo-Json -Compress
`], { windowsHide: true, env: cleanPSEnv() });
    const killTimer = setTimeout(() => { try { ps.kill(); } catch {} }, SYSTEM_STATUS_PS_TIMEOUT_MS);
    killTimer.unref();
    ps.stdout.on("data", (d) => (out += d.toString()));
    ps.stderr.on("data", (d) => (out += d.toString()));
    ps.on("close", () => {
      clearTimeout(killTimer);
      try { resolve(JSON.parse(out.trim())); } catch { resolve(null); }
    });
    ps.on("error", () => { clearTimeout(killTimer); resolve(null); });
  });
}

function ensureSystemStatusCollection() {
  if (!systemStatusInflight) {
    systemStatusInflight = collectSystemStatus()
      .then((data) => {
        if (data) systemStatusCache = { data, at: Date.now() };
        systemStatusInflight = null;
        return data;
      })
      .catch(() => {
        systemStatusInflight = null;
        return null;
      });
  }
  return systemStatusInflight;
}

function getSystemStatus(res, allowedOrigin = BASE_URL) {
  const fresh = systemStatusCache.data && Date.now() - systemStatusCache.at < SYSTEM_STATUS_TTL_MS;
  if (fresh) return sendJson(res, 200, systemStatusCache.data, allowedOrigin);
  // Stale-while-revalidate: com cache vencido, a coleta começa em background e
  // o último valor existente responde na hora — nenhum poll fica bloqueado.
  ensureSystemStatusCollection();
  if (systemStatusCache.data) return sendJson(res, 200, systemStatusCache.data, allowedOrigin);
  // Cold start (sem nada em cache): aguarda a coleta com teto de resposta.
  let settled = false;
  const finish = (data) => {
    if (settled) return;
    settled = true;
    sendJson(res, 200, data, allowedOrigin);
  };
  const fallback = () => systemStatusCache.data || SYSTEM_STATUS_EMPTY;
  const timer = setTimeout(() => finish(fallback()), SYSTEM_STATUS_RESPONSE_TIMEOUT_MS);
  timer.unref();
  ensureSystemStatusCollection().then((data) => {
    clearTimeout(timer);
    finish(data || fallback());
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}`);
  const path = url.pathname;
  const allowedOrigin = getAllowedOrigin(req);
  if (req.method === "OPTIONS") {
    const requestOrigin = req.headers.origin || "";
    const originTrusted = !requestOrigin
      || isAllowedWebOrigin(requestOrigin, BASE_URL)
      || isTrustedClientOrigin(requestOrigin, mobileExtraOrigins())
      || isExtensionOrigin(requestOrigin)
      || isNppOrigin(requestOrigin);
    if (!originTrusted) {
      return sendJson(res, 403, { error: "Origem não autorizada." }, BASE_URL);
    }
    cors(res, requestOrigin || allowedOrigin);
    res.writeHead(204);
    return res.end();
  }

function guardLocalModelPull(body) {
  let ollamaBase;
  try { ollamaBase = new URL(OLLAMA_URL); } catch { return { error: "URL do Ollama local inválida." }; }
  if (ollamaBase.protocol !== "http:" || ollamaBase.hostname !== "127.0.0.1" || ollamaBase.username || ollamaBase.password) {
    return { error: "Downloads do catálogo local exigem Ollama em 127.0.0.1; endereços cloud/remotos são bloqueados." };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Envie um objeto com o nome exato de um modelo do catálogo local." };
  }
  const model = typeof body.model === "string" ? body.model.trim() : "";
  if (model === "qwen2.5-coder:7b" || /:cloud$/i.test(model) || /(?:^|[:./-])(?:27|30|32|34|70|72|120|235)b(?=[:.-]|$)/i.test(model)) {
    return { error: "Este instalador aceita somente modelos locais pequenos do catálogo; o modelo solicitado está bloqueado." };
  }
  if (!LOCAL_MODEL_PULL_ALLOWLIST.has(model)) {
    return { error: "Modelo fora do catálogo local permitido. Modelos cloud e outros IDs não são aceitos por esta rota." };
  }
  for (const key of Object.keys(body)) delete body[key];
  body.model = model;
  body.stream = true;
  auditLog(AuditLevel.SECURITY, "local_model_pull_requested", { model });
  return null;
}

  try {
    // ── Chaves de API & Provedores: rotas /providers* ───────────────
    if (path === "/providers" || path.startsWith("/providers/")) {
      const handled = await handleProviderRoutes(req, res, url, { sendJson, readBody, allowedOrigin, isAuthorized });
      if (handled) return;
    }

    // ── Memória, biblioteca e personas do Chat Integrado ────────
    if (path === "/api/user-library" || path.startsWith("/api/user-library/")) {
      const handled = await handleUserLibraryRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── Hardware/NitroSense: sensores ao vivo, status de licença e backup ──
    // Montado ANTES do catch-all /api/* do chat-integrado (que responde 404).
    if (path.startsWith("/api/hardware") || path.startsWith("/api/nitrosense")) {
      const handled = await handleHardwareRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── Embeddings (memória local da extensão): proxy do Ollama ────
    if (path === "/api/embed" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
      return proxyOllamaEmbeddings(req, res, allowedOrigin);
    }

    // ── Chat Integrado: rotas /api/* ───────────────────────────────
    if (path.startsWith("/api/")) {
      const handled = await handleApiRoute(req, res, url, { isAuthorized, allowedOrigin, autorizarDesktopCommander });
      if (handled) return;
    }

    // ── Gestão de Memórias: rotas /memories/* ───────────────────────
    if (path.startsWith("/memories/")) {
      const handled = await handleMemoryRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── Bridge do browser-agent: rotas /bridge/* (receibos Ed25519) ─
    if (path === "/bridge" || path.startsWith("/bridge/")) {
      const handled = await handleBridgeRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── Habilidades da extensão: rotas /skills/* ────────────────────
    if (path === "/skills" || path.startsWith("/skills/")) {
      const handled = await handleSkillRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── Gestão de Operações/Comandos: rotas /operations* ────────────
    if (path === "/operations" || path.startsWith("/operations/")) {
      const handled = await handleOperationRoutes(req, res, url, { isAuthorized, exigirPainelAdmin, allowedOrigin, reloadRegistry });
      if (handled) return;
    }

    // ── Perfil do Agente: leitura/edição dos Soul.md ────────────────
    if (path === "/soul" || path.startsWith("/soul/")) {
      const handled = await handleSoulRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── Computer Use: rotas /computer-use/* ─────────────────────────
    if (path === "/computer-use" || path.startsWith("/computer-use/")) {
      const handled = await handleComputerUseRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── Engenharia Reversa (REA): rotas /rea/* ──────────────────────
    // Só análise de artefato entregue (leitura). O alvo nunca é executado.
    if (path === "/rea" || path.startsWith("/rea/")) {
      const handled = await handleReaRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── DeepSeek Harness (dsh): rotas /dsh/* ────────────────────────
    // Tarefa headless em cascata de provedores; a chave vai só pelo env do filho.
    if (path === "/dsh" || path.startsWith("/dsh/")) {
      const handled = await handleDshRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // ── Integração OpenCode: status somente leitura ─────────────────
    if (path === "/opencode" || path.startsWith("/opencode/")) {
      const handled = await handleOpenCodeRoutes(req, res, url, { isAuthorized, allowedOrigin });
      if (handled) return;
    }

    // Removido: a UI recebe o token só pelo HTML (shouldInjectSession). Este
    // endpoint JSON não era usado e entregava o token a qualquer processo local
    // que forjasse Sec-Fetch-*.
    if (path === "/session-bootstrap") {
      return sendJson(res, 410, { error: "Endpoint removido. Abra o painel no navegador." }, allowedOrigin);
    }

    if (path === "/aprovacoes/solicitar" && req.method === "POST") {
      if (!isAuthorized(req) || headerValue(req, "x-mestre-client") !== "mcp") {
        return sendJson(res, 403, { ok: false, reason: "Só o cliente MCP abre um pedido. Quem aprova é a interface." }, allowedOrigin);
      }
      const body = await readBody(req, 8192);
      const pending = approvals.request({ action: body.acao, args: body.args, requester: "mcp" });
      if (!pending.ok) return sendJson(res, 400, pending, allowedOrigin);
      return sendJson(res, 202, { ...pending, mensagem: "aguardando aprovação" }, allowedOrigin);
    }

    if (path === "/aprovacoes/pendentes" && req.method === "GET") {
      if (!isAuthorized(req) || headerValue(req, "x-mestre-client") !== "v10-web") {
        return sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
      }
      return sendJson(res, 200, { pendentes: approvals.listPending() }, allowedOrigin);
    }

    const approvalAction = path.match(/^\/aprovacoes\/([A-Za-z0-9_-]+)(?:\/(permitir|negar|consumir))?$/);
    if (approvalAction && req.method === "GET" && !approvalAction[2]) {
      if (!isAuthorized(req)) return sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
      const item = approvals.get(approvalAction[1]);
      if (!item) return sendJson(res, 404, { error: "Aprovação não encontrada." }, allowedOrigin);
      return sendJson(res, 200, item, allowedOrigin);
    }
    if (approvalAction && req.method === "POST" && approvalAction[2]) {
      const id = approvalAction[1];
      const acao = approvalAction[2];
      const client = headerValue(req, "x-mestre-client");
      if (!isAuthorized(req)) return sendJson(res, 403, { ok: false, reason: "Cliente não autorizado." }, allowedOrigin);
      if (acao === "permitir" || acao === "negar") {
        if (client !== "v10-web") return sendJson(res, 403, { ok: false, reason: "Só a interface permite ou nega." }, allowedOrigin);
        if (acao === "permitir" && !exigirAdmin(req, res, allowedOrigin)) return;
        const result = acao === "permitir" ? approvals.permit(id) : approvals.deny(id);
        return sendJson(res, result.ok ? 200 : 409, result, allowedOrigin);
      }
      if (client !== "mcp") return sendJson(res, 403, { ok: false, reason: "Consumo reservado ao cliente que pediu." }, allowedOrigin);
      const body = await readBody(req, 8192);
      const result = approvals.consume(id, body.acao, body.args);
      return sendJson(res, result.ok ? 200 : 403, result, allowedOrigin);
    }

    // Token da extensão: só o painel na própria origem com sessão válida consegue ler.
    // A página de chaves usa isto para mostrar/copiar o token da extensão do navegador.
    if (path === "/extension-token" && req.method === "GET") {
      // Least privilege: só o painel desktop local (loopback direto) lê o token.
      // Mobile na LAN/túnel fica de fora mesmo com MESTRE_MOBILE_TOKEN válido.
      if (!isAuthorized(req) || headerValue(req, "x-mestre-client") !== "v10-web" || !isDirectLoopback(req)) {
        return sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
      }
      return sendJson(res, 200, { token: EXTENSION_TOKEN, origem: EXTENSION_TOKEN_SOURCE }, allowedOrigin);
    }

    // Cofre de opções da extensão: backup/restauração de chrome.storage.local.
    // Somente a extensão carregada (origem conhecida) em loopback direto; sem
    // exigir o token, para que a extensão consiga recuperar o próprio token.
    if (path === "/chrome-options-vault" && (req.method === "GET" || req.method === "POST")) {
      const originCofre = req.headers.origin || "";
      if (!isDirectLoopback(req) || !originCofre || !isExtensionOrigin(originCofre)) {
        return sendJson(res, 403, { ok: false, reason: "Cofre acessível apenas pela extensão carregada, via loopback." }, allowedOrigin);
      }
      if (req.method === "POST") {
        let bruto;
        try { bruto = await readBody(req, 8192); } catch { bruto = null; }
        const ok = writeChromeOptionsVault(bruto);
        try { auditLog(AuditLevel.SECURITY, "cofre_extensao_" + (ok ? "salvo" : "recusado"), { origem: originCofre }); } catch { /* segue */ }
        return sendJson(res, ok ? 200 : 400, { ok }, allowedOrigin);
      }
      // Cofre vazio: devolve o token corrente do launcher como fallback, pois
      // o token vivo aqui é a fonte da verdade (data/extension-token.json).
      const doCofre = readChromeOptionsVault();
      const settings = doCofre || (EXTENSION_TOKEN ? { extensionToken: EXTENSION_TOKEN } : null);
      return sendJson(res, 200, { ok: true, settings, origem: doCofre ? "cofre" : "token-launcher" }, allowedOrigin);
    }

    if (path === "/ping") {
      return sendJson(res, 200, {
        status: "ok",
        admin: isElevated,
        state: getRunningJobCount() > 0 ? "busy" : "idle",
        activeJobs: getRunningJobCount(),
        version: APP_VERSION,
        pid: process.pid,
      }, allowedOrigin);
    }

    // Endpoint MCP Streamable HTTP (JSON-RPC) — montado in-process via grokbot-bridge.
    if (path === "/mcp") {
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": allowedOrigin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Mestre-Client, X-Mestre-Mcp-Token, Mcp-Session-Id",
        });
        res.end();
        return;
      }
      if (req.method === "POST") {
        // Só JSON: bloqueia POST "simples" (text/plain, form) que uma página web
        // conseguiria enviar sem preflight de CORS.
        const contentType = headerValue(req, "content-type").toLowerCase();
        if (!contentType.startsWith("application/json")) {
          return sendJson(res, 415, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Content-Type precisa ser application/json." } }, allowedOrigin);
        }
        if (!isMcpHttpAuthorized(req)) {
          return sendJson(res, 401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Token MCP ausente ou inválido. Envie X-Mestre-Mcp-Token (ou Authorization: Bearer) com o MESTRE_LOCAL_MCP_TOKEN." } }, allowedOrigin);
        }
      }
      return handleMcpHttpEndpoint(req, res, {
        allowedOrigin, readBody, runAllowedOperation,
        aprovarFerramenta: (ferramenta, argumentos, approvalId) =>
          usarAprovacao({ action: "mcp_tool", args: { ferramenta, argumentos }, approvalId, requester: "mcp" }),
      });
    }

    if (path === "/mcp-status") {
      // Endpoint /mcp montado in-process — status leve, sem probe de rede a cada poll da UI.
      return sendJson(res, 200, {
        status: "online",
        version: APP_VERSION,
        endpoint: "/mcp",
        modelProfile: process.env.OLLAMA_MODEL_PROFILE || "balanced",
        model: process.env.OLLAMA_MODEL || "qwen2.5-coder:3b-instruct",
      }, allowedOrigin);
    }

    if (path === "/status") {
      return getSystemStatus(res, allowedOrigin);
    }

    if (path === "/run" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado.", state: "forbidden" }, allowedOrigin);
      if (getRunningJobCount() >= MAX_CONCURRENT_JOBS) {
        return sendJson(res, 429, { success: false, output: "Limite de comandos simultâneos atingido.", state: "busy" }, allowedOrigin);
      }
      const body = await readBody(req);
      const resolved = resolveCommand(body);
      if (resolved.error) {
        return sendJson(res, 403, { success: false, output: resolved.error }, allowedOrigin);
      }
      if (resolved.destructive) {
        const client = headerValue(req, "x-mestre-client");
        if (client === "v10-web") {
          if (body.confirmado !== true) {
            return sendJson(res, 403, { success: false, output: "Operação destrutiva exige confirmação na interface.", state: "confirmation_required" }, allowedOrigin);
          }
        } else {
          const aprovacao = aprovarDestrutiva(resolved, body, client || "mcp");
          if (aprovacao.state === "pending") {
            return sendJson(res, 409, { success: false, state: "pending", approvalId: aprovacao.approvalId, expiresAt: aprovacao.expiresAt, output: "aguardando aprovação", mensagem: "aguardando aprovação" }, allowedOrigin);
          }
          if (!aprovacao.ok) {
            return sendJson(res, 403, { success: false, output: aprovacao.reason, state: "confirmation_required" }, allowedOrigin);
          }
        }
      }
      recordOperationRun(resolved.id);
      const id = runPowerShell(resolved.cmd, { id: resolved.id, destructive: resolved.destructive });
      return sendJson(res, 202, {
        success: true,
        accepted: true,
        jobId: id,
        state: "running",
        activeJobs: getRunningJobCount(),
        operationId: resolved.id,
      }, allowedOrigin);
    }

    // Resolve o comando contra a whitelist SEM executar. A UI usa os metadados
    // para exibir uma confirmação explícita antes de qualquer execução sugerida pela IA.
    if (path === "/classify" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { allowed: false, reason: "Cliente não autorizado." }, allowedOrigin);
      const body = await readBody(req, 64 * 1024);
      return sendJson(res, 200, classifyCommand(body), allowedOrigin);
    }

    // Estado do Modo Livre (ligado/desligado). GET consulta, POST alterna.
    if (path === "/admin-login.html" && req.method === "GET") {
      try {
        const html = await readFile(join(__dirname, "admin-login.html"), "utf8");
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
        });
        return res.end(html);
      } catch {
        return sendJson(res, 404, { error: "admin-login.html não encontrado" }, allowedOrigin);
      }
    }
    // Login do administrador. Só do próprio computador, na origem do launcher.
    if (path === "/admin/status" && req.method === "GET") {
      return sendJson(res, 200, { configurado: adminAuth.estaConfigurado(), logado: adminLogado(req) }, allowedOrigin);
    }
    if (path === "/admin/login" && req.method === "POST") {
      if (!isDirectLoopback(req) || !isAllowedWebOrigin(headerValue(req, "origin") || BASE_URL, BASE_URL)) {
        return sendJson(res, 403, { ok: false, motivo: "Login só pela própria interface local." }, allowedOrigin);
      }
      const body = await readBody(req, 4096);
      const r = await adminAuth.entrar(body.senha);
      if (!r.ok) return sendJson(res, 401, { ok: false, motivo: r.motivo }, allowedOrigin);
      res.setHeader("Set-Cookie", cookieSessao(r.token, ADMIN_TTL_SEG));
      await auditLog(AuditLevel.SECURITY, "admin_login", { sucesso: true }, "v10-web");
      return sendJson(res, 200, { ok: true, expiraEm: r.expiraEm }, allowedOrigin);
    }
    if (path === "/admin/logout" && req.method === "POST") {
      adminAuth.sair(tokenDoCookie(req.headers.cookie || ""));
      res.setHeader("Set-Cookie", cookieSairSessao());
      return sendJson(res, 200, { ok: true }, allowedOrigin);
    }
    if (path === "/modo-livre" && req.method === "GET") {
      if (!isAuthorized(req)) return sendJson(res, 403, { enabled: false, reason: "Cliente não autorizado." }, allowedOrigin);
      return sendJson(res, 200, modoLivre.estado(), allowedOrigin);
    }
    if (path === "/modo-livre" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, reason: "Cliente não autorizado." }, allowedOrigin);
      const body = await readBody(req, 4096);
      if (typeof body?.enabled !== "boolean") {
        return sendJson(res, 400, { success: false, reason: "O campo enabled precisa ser true ou false." }, allowedOrigin);
      }
      const client = headerValue(req, "x-mestre-client");
      // Pela interface liga só com o login de administrador. O cliente mcp só pede:
      // quem libera é a aprovação de uso único, que também exige o login (/aprovacoes/:id/permitir).
      if (body.enabled === true && client !== "mcp" && !exigirAdmin(req, res, allowedOrigin)) return;
      if (body.enabled === true) {
        if (client === "mcp") {
          if (!body.approvalId) {
            const pending = approvals.request({ action: "definir_modo_livre", args: { enabled: true }, requester: "mcp" });
            return sendJson(res, 409, { success: false, state: "pending", approvalId: pending.approvalId, expiresAt: pending.expiresAt, mensagem: "aguardando aprovação", reason: "aguardando aprovação" }, allowedOrigin);
          }
          const consumed = approvals.consume(body.approvalId, "definir_modo_livre", { enabled: true });
          if (!consumed.ok) return sendJson(res, 403, { success: false, reason: consumed.reason }, allowedOrigin);
        } else if (client !== "v10-web" || body.confirmacaoHumana !== true) {
          return sendJson(res, 403, { success: false, reason: "O Modo Livre só liga com a sua confirmação na interface." }, allowedOrigin);
        }
      }
      const state = modoLivre.definir(body.enabled);
      await auditLog(AuditLevel.SECURITY, "modo_livre_toggle", { enabled: state.enabled, client }, client || "unknown");
      return sendJson(res, 200, { success: true, ...state }, allowedOrigin);
    }

    // Comando fora da whitelist. Pela interface, só com o Modo Livre ligado
    // (opt-in humano). Pela IA, só com aprovação de uso único daquele comando.
    // A regex isCriticalFreeCommand é melhor esforço e não protege o caminho da IA.
    if (path === "/run-free" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado.", state: "forbidden" }, allowedOrigin);
      if (getRunningJobCount() >= MAX_CONCURRENT_JOBS) {
        return sendJson(res, 429, { success: false, output: "Limite de comandos simultâneos atingido.", state: "busy" }, allowedOrigin);
      }
      const body = await readBody(req);
      const cmd = typeof body.cmd === "string" ? body.cmd : "";
      if (!cmd || cmd.length > MAX_CMD_LENGTH) {
        return sendJson(res, 400, { success: false, output: "Comando ausente ou excede o limite de tamanho." }, allowedOrigin);
      }
      const client = headerValue(req, "x-mestre-client");
      // Pela interface, executar comando livre exige login de administrador.
      if (client !== "mcp" && !exigirAdmin(req, res, allowedOrigin)) return;
      if (client === "mcp") {
        if (!body.approvalId) {
          const pending = approvals.request({ action: "executar_comando_livre", args: { cmd }, requester: "mcp" });
          return sendJson(res, 409, { success: false, state: "pending", approvalId: pending.approvalId, expiresAt: pending.expiresAt, output: "aguardando aprovação", mensagem: "aguardando aprovação" }, allowedOrigin);
        }
        const consumed = approvals.consume(body.approvalId, "executar_comando_livre", { cmd });
        if (!consumed.ok) {
          return sendJson(res, 403, { success: false, output: consumed.reason, state: "confirmation_required" }, allowedOrigin);
        }
      } else if (!modoLivre.estado().enabled) {
        return sendJson(res, 403, { success: false, output: "Modo Livre está desligado ou expirou. Ative em /modo-livre antes de executar comandos fora da whitelist.", state: "forbidden" }, allowedOrigin);
      } else if (isCriticalFreeCommand(cmd)) {
        await auditLog(AuditLevel.SECURITY, "run_free_blocked_critical", { cmd }, client || "unknown");
        return sendJson(res, 400, { success: false, output: "Comando bloqueado: operação crítica demais para o Modo Livre. Cadastre uma operação na whitelist com confirmação explícita.", state: "blocked" }, allowedOrigin);
      }
      await auditLog(AuditLevel.SECURITY, "run_free_command", { cmd, expiresAt: modoLivre.estado().expiresAt }, req.headers["x-mestre-client"] || "unknown");
      const id = runPowerShell(cmd, { id: "livre", destructive: true });
      return sendJson(res, 202, {
        success: true,
        accepted: true,
        jobId: id,
        state: "running",
        activeJobs: getRunningJobCount(),
        operationId: "livre",
      }, allowedOrigin);
    }

    if (path === "/run-status") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado.", state: "forbidden" }, allowedOrigin);
      const id = url.searchParams.get("id");
      const job = jobs.get(id);
      if (!job) return sendJson(res, 404, { success: false, output: "Job not found", state: "not_found" }, allowedOrigin);
      return sendJson(res, 200, {
        jobId: job.id,
        state: job.state,
        success: job.state === "completed" ? job.success : null,
        running: job.state === "running",
        done: job.state !== "running",
        exitCode: job.exitCode,
        resultado: job.resultado,
        output: job.output || "",
        activeJobs: getRunningJobCount(),
        operationId: job.operationId,
      }, allowedOrigin);
    }

    // Encerra o próprio launcher. Usa a mesma autorização do /run (origem + header
    // X-Mestre-Client), então só a UI local, o MCP ou a extensão autenticada podem
    // chamar. Responde antes de sair para o cliente receber a confirmação.
    if (path === "/shutdown" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      const ativos = getRunningJobCount();
      sendJson(res, 200, {
        success: true,
        output: ativos > 0
          ? `Launcher encerrando. ${ativos} comando(s) em execução serão interrompidos.`
          : "Launcher encerrando.",
        activeJobs: ativos,
        pid: process.pid,
      }, allowedOrigin);
      res.on("finish", () => {
        console.log(`Encerrando launcher por solicitação da interface (jobs ativos: ${ativos}).`);
        for (const job of jobs.values()) {
          if (job.state === "running" && job.child) killProcessTree(job.child);
        }
        server.close(() => process.exit(0));
        // Conexões keep-alive (navegador, extensão) seguravam o close e a porta 7777.
        server.closeAllConnections?.();
        // Rede de segurança: sai mesmo que algo ainda segure o loop.
        setTimeout(() => process.exit(0), 1500).unref();
      });
      return;
    }

    // Agentes CLI: detecção, versão, comando e link de instalação (só leitura).
    if (path === "/cli-agents" && req.method === "GET") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      const fresh = url.searchParams.get("refresh") === "1";
      if (!fresh && cliAgentsCache.data && Date.now() - cliAgentsCache.at < 60000) {
        return sendJson(res, 200, { success: true, agents: cliAgentsCache.data, cached: true }, allowedOrigin);
      }
      const script = join(PROJECT_DIR, "scripts", "cli-agents.ps1");
      const shell = resolvePwsh();
      const agents = await new Promise((resolveAgents) => {
        let out = "";
        let err = "";
        const child = spawn(shell, ["-NoProfile", "-File", script, "-Action", "status-json"], {
          windowsHide: true,
          env: { ...process.env, MESTRE_PROJETO_PATH: PROJECT_DIR },
        });
        const timer = setTimeout(() => { try { child.kill(); } catch {} resolveAgents(null); }, 30000);
        child.stdout.on("data", (d) => (out += d.toString("utf8")));
        child.stderr?.on("data", (d) => { err += d.toString("utf8"); });
        child.on("error", () => { clearTimeout(timer); resolveAgents(null); });
        child.on("close", () => {
          clearTimeout(timer);
          try { const parsed = JSON.parse(out.slice(Math.max(0, out.indexOf("[")))); resolveAgents(Array.isArray(parsed) ? parsed : [parsed]); }
          catch {
            if (err.trim()) console.error("[cli-agents]", shell, err.trim().slice(0, 500));
            resolveAgents(null);
          }
        });
      });
      if (!agents) return sendJson(res, 503, { success: false, output: mensagemFalhaAgentesCli(shell) }, allowedOrigin);
      cliAgentsCache = { at: Date.now(), data: agents };
      return sendJson(res, 200, { success: true, agents }, allowedOrigin);
    }

    // Instalador dos agentes CLI: abre o terminal com o comando oficial do
    // catálogo (cli-agents.ps1 -Action install -Id <id>). O clique do painel é
    // a escolha explícita do usuário; nada instala escondido ou automático.
    if (path === "/cli-agents/install" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      const body = await readBody(req, 4 * 1024);
      const id = String(body.id || "").toLowerCase();
      if (!CLI_AGENT_IDS.includes(id)) return sendJson(res, 400, { success: false, output: "Agente desconhecido: " + id }, allowedOrigin);
      const conhecido = Array.isArray(cliAgentsCache.data) ? cliAgentsCache.data.find((item) => item.id === id) : null;
      if (!conhecido) return sendJson(res, 503, { success: false, output: "Lista de agentes desatualizada; abra o menu e clique em Atualizar." }, allowedOrigin);
      if (!conhecido.instalar_cmd) return sendJson(res, 400, { success: false, output: (conhecido.nome || id) + " não tem instalador de um clique no catálogo; use o link oficial." }, allowedOrigin);
      const script = join(PROJECT_DIR, "scripts", "cli-agents.ps1");
      const shell = resolvePwsh();
      const result = await new Promise((resolveInstall) => {
        let out = "";
        const child = spawn(shell, ["-NoProfile", "-File", script, "-Action", "install", "-Id", id], {
          windowsHide: true,
          env: { ...process.env, MESTRE_PROJETO_PATH: PROJECT_DIR },
        });
        const timer = setTimeout(() => { try { child.kill(); } catch {} resolveInstall({ ok: false, output: out.trim() }); }, 20000);
        child.stdout.on("data", (d) => (out += d.toString("utf8")));
        child.on("error", () => { clearTimeout(timer); resolveInstall({ ok: false, output: out.trim() }); });
        child.on("close", (code) => { clearTimeout(timer); resolveInstall({ ok: code === 0, output: out.trim() }); });
      });
      if (!result.ok) return sendJson(res, 500, { success: false, output: result.output || "Falha ao abrir o instalador." }, allowedOrigin);
      cliAgentsCache = { at: 0, data: null };
      return sendJson(res, 200, { success: true, output: "Terminal do instalador aberto — acompanhe lá e clique ↻ Atualizar ao terminar." }, allowedOrigin);
    }

    // ===== AnythingLLM (integração nativa) =====
    // O AnythingLLM Desktop carrega servidores MCP de
    // %APPDATA%\anythingllm-desktop\storage\plugins\anythingllm_mcp_servers.json.
    // A integração registra o MCP server do Mestre (stdio) ali, com o token
    // local lido server-side — o token NUNCA é enviado ao navegador.
    const ALLM_CONFIG_PATH = () => {
      const roaming = process.env.APPDATA || join(process.env.USERPROFILE || "", "AppData", "Roaming");
      return join(roaming, "anythingllm-desktop", "storage", "plugins", "anythingllm_mcp_servers.json");
    };
    const ALLM_EXE_PATH = () => {
      const local = process.env.LOCALAPPDATA || join(process.env.USERPROFILE || "", "AppData", "Local");
      return join(local, "Programs", "AnythingLLM", "AnythingLLM.exe");
    };
    function allmRodando() {
      return new Promise((resolveRunning) => {
        let out = "";
        const child = spawn("tasklist", ["/FI", "IMAGENAME eq AnythingLLM.exe", "/NH"], { windowsHide: true });
        child.stdout.on("data", (d) => (out += d.toString("utf8")));
        child.on("error", () => resolveRunning(false));
        child.on("close", () => resolveRunning(out.includes("AnythingLLM.exe")));
      });
    }
    function allmLerServidores() {
      const cfg = ALLM_CONFIG_PATH();
      if (!existsSync(cfg)) return {};
      try {
        const parsed = JSON.parse(readFileSync(cfg, "utf8"));
        return parsed && typeof parsed.mcpServers === "object" ? parsed.mcpServers : {};
      } catch {
        return {};
      }
    }

    if (path === "/anythingllm/status" && req.method === "GET") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      const exe = ALLM_EXE_PATH();
      const servidores = allmLerServidores();
      const entry = servidores["Mestre do PC"];
      return sendJson(res, 200, {
        success: true,
        instalado: existsSync(exe),
        rodando: await allmRodando(),
        configExiste: existsSync(ALLM_CONFIG_PATH()),
        mestreConfigurado: Boolean(entry),
        mestreComToken: Boolean(entry && entry.env && entry.env.MESTRE_LOCAL_MCP_TOKEN),
        outrosServidores: Object.keys(servidores).filter((k) => k !== "Mestre do PC").length,
      }, allowedOrigin);
    }

    if (path === "/anythingllm/mcp-write" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      if (!isLocalMcpEnabled()) return sendJson(res, 503, { success: false, output: "Token MCP local ausente (.env.local). Reinicie o launcher para gerar." }, allowedOrigin);
      const cfg = ALLM_CONFIG_PATH();
      let content = {};
      try {
        if (existsSync(cfg)) {
          const parsed = JSON.parse(readFileSync(cfg, "utf8"));
          if (parsed && typeof parsed === "object") content = parsed;
        }
      } catch {
        content = {}; // arquivo corrompido: preserva no backup e recria
      }
      // Backup único da primeira integração, para reverter se preciso.
      const bak = cfg + ".pre-mestre"
      if (!existsSync(bak) && existsSync(cfg)) {
        try { writeFileSync(bak, readFileSync(cfg, "utf8")); } catch { /* segue */ }
      }
      content.mcpServers = content.mcpServers && typeof content.mcpServers === "object" ? content.mcpServers : {};
      content.mcpServers["Mestre do PC"] = {
        description: "Integração nativa com o Mestre do PC: todas as operações do launcher aparecem como tools MCP no AnythingLLM (stdio).",
        command: process.execPath,
        args: [join(PROJECT_DIR, "mcp-server", "index.js")],
        env: {
          MESTRE_BASE_URL: "http://127.0.0.1:7777",
          MESTRE_PROJETO_PATH: PROJECT_DIR,
          MESTRE_LOCAL_MCP_TOKEN: process.env.MESTRE_LOCAL_MCP_TOKEN,
        },
      };
      await mkdir(dirname(cfg), { recursive: true });
      writeFileSync(cfg, JSON.stringify(content, null, 2));
      try {
        await auditLog(AuditLevel.INFO, "anythingllm-mcp-integrado", { cfg, servidores: Object.keys(content.mcpServers).length });
      } catch { /* segue */ }
      return sendJson(res, 200, {
        success: true,
        output: "Integração escrita. No AnythingLLM: Settings → AI Providers → MCP → ative \"Mestre do PC\", depois use @agent no chat.",
        cfg,
        servidores: Object.keys(content.mcpServers),
      }, allowedOrigin);
    }

    // ===== Catálogo de servidores MCP (github.com/topics/mcp-server) =====
    // Lista viva de repositórios do tópico (API pública do GitHub, sem token,
    // cache de 10 min) mesclada com o catálogo curado de servidores oficiais.
    // Nada é instalado escondido: o painel só registra servidores no AnythingLLM
    // por clique explícito em "Adicionar".
    let mcpServersCache = { at: 0, data: null };
    const MCPSERVERS_CURADOS = [
      { id: "filesystem", nome: "Filesystem (oficial)", exec: "npx", npmPkg: "@modelcontextprotocol/server-filesystem", args: ["-y", "@modelcontextprotocol/server-filesystem", "%USERPROFILE%"], tipo: "stdio", repo: "https://github.com/modelcontextprotocol/servers", desc: "Acesso controlado a arquivos e pastas do PC." },
      { id: "memory", nome: "Memory (oficial)", exec: "npx", npmPkg: "@modelcontextprotocol/server-memory", args: ["-y", "@modelcontextprotocol/server-memory"], tipo: "stdio", repo: "https://github.com/modelcontextprotocol/servers", desc: "Grafo de memória persistente para o agente lembrar fatos." },
      { id: "sequential-thinking", nome: "Sequential Thinking (oficial)", exec: "npx", npmPkg: "@modelcontextprotocol/server-sequential-thinking", args: ["-y", "@modelcontextprotocol/server-sequential-thinking"], tipo: "stdio", repo: "https://github.com/modelcontextprotocol/servers", desc: "Raciocínio passo a passo estruturado." },
      { id: "puppeteer", nome: "Puppeteer (oficial)", exec: "npx", npmPkg: "@modelcontextprotocol/server-puppeteer", args: ["-y", "@modelcontextprotocol/server-puppeteer"], tipo: "stdio", repo: "https://github.com/modelcontextprotocol/servers", desc: "Automação de navegador: navegar, clicar, capturar telas." },
      { id: "everything", nome: "Everything (oficial)", exec: "npx", npmPkg: "@modelcontextprotocol/server-everything", args: ["-y", "@modelcontextprotocol/server-everything"], tipo: "stdio", repo: "https://github.com/modelcontextprotocol/servers", desc: "Servidor de teste com todas as features MCP." },
      { id: "github", nome: "GitHub (oficial)", exec: "npx", npmPkg: "@modelcontextprotocol/server-github", args: ["-y", "@modelcontextprotocol/server-github"], tipo: "stdio", envKey: "GITHUB_PERSONAL_ACCESS_TOKEN", repo: "https://github.com/modelcontextprotocol/servers", desc: "Issues, PRs e repos via API do GitHub (exige PAT)." },
      { id: "brave-search", nome: "Brave Search (oficial)", exec: "npx", npmPkg: "@modelcontextprotocol/server-brave-search", args: ["-y", "@modelcontextprotocol/server-brave-search"], tipo: "stdio", envKey: "BRAVE_API_KEY", repo: "https://github.com/modelcontextprotocol/servers", desc: "Busca na web via API do Brave (exige chave)." },
      { id: "fetch", nome: "Fetch (oficial)", exec: "uvx", uvPkg: "mcp-server-fetch", args: ["mcp-server-fetch"], tipo: "stdio", repo: "https://github.com/modelcontextprotocol/servers", desc: "Busca e extrai conteúdo de páginas web (precisa uv/uvx)." },
      { id: "time", nome: "Time (oficial)", exec: "uvx", uvPkg: "mcp-server-time", args: ["mcp-server-time"], tipo: "stdio", repo: "https://github.com/modelcontextprotocol/servers", desc: "Horários, fusos e conversão de tempo." },
      { id: "context7", nome: "Context7 (Upstash)", exec: "npx", npmPkg: "@upstash/context7-mcp", args: ["-y", "@upstash/context7-mcp"], tipo: "stdio", repo: "https://github.com/upstash/context7", desc: "Documentação atualizada de bibliotecas no prompt." },
      { id: "desktop-commander", nome: "Desktop Commander", exec: "npx", npmPkg: "@wonderwhy-er/desktop-commander", args: ["-y", "@wonderwhy-er/desktop-commander"], tipo: "stdio", repo: "https://github.com/wonderwhy-er/DesktopCommanderMCP", desc: "Execução de comandos e edição de arquivos locais." },
    ];
    function mcpServersDetectarInstalados() {
      // Uma única chamada npm/uv por refresh; a detecção não precisa ser
      // instantânea porque fica no cache de 10 min do catálogo.
      const out = { npm: "", uv: "" };
      try { out.npm = spawnSync("cmd", ["/c", "npm ls -g --depth=0"], { windowsHide: true, timeout: 20000 }).stdout?.toString() || ""; } catch { /* npm ausente */ }
      try { out.uv = spawnSync("cmd", ["/c", "uv tool list"], { windowsHide: true, timeout: 10000 }).stdout?.toString() || ""; } catch { /* uv ausente */ }
      return out;
    }
    function allmServerWinCmd(item) {
      // Windows: npx/uvx precisam do cmd.exe como shim do .cmd.
      if (!item.exec) return null;
      const shim = item.exec === "npx" || item.exec === "uvx" ? ["cmd", "/c"] : [];
      return { command: shim[0] || item.exec, args: shim[1] ? [shim[1], item.exec, ...item.args] : [...item.args] };
    }

    if (path === "/mcp-servers" && req.method === "GET") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      const fresh = url.searchParams.get("refresh") === "1";
      if (!fresh && mcpServersCache.data && Date.now() - mcpServersCache.at < 600000) {
        return sendJson(res, 200, { success: true, ...mcpServersCache.data, cached: true }, allowedOrigin);
      }
      let vivos = [];
      try {
        const r = await fetch("https://api.github.com/search/repositories?q=topic:mcp-server&sort=stars&order=desc&per_page=12", {
          headers: { "User-Agent": "MestreDoPC-Panel", Accept: "application/vnd.github+json" },
          signal: AbortSignal.timeout(8000),
        });
        if (r.ok) {
          const data = await r.json();
          vivos = (data.items || []).map((it) => ({
            id: it.name, nome: it.name, owner: it.owner?.login || "",
            stars: it.stargazers_count, desc: (it.description || "").slice(0, 160), repo: it.html_url,
          }));
        }
      } catch { /* offline: catálogo curado segue */ }
      const servidoresInstalados = Object.keys(allmLerServidores());
      let instaladosRaw = null;
      if (!fresh && mcpServersCache.data?._instaladosRaw) instaladosRaw = mcpServersCache.data._instaladosRaw;
      if (!instaladosRaw) instaladosRaw = mcpServersDetectarInstalados();
      const curados = MCPSERVERS_CURADOS.map((s) => ({
        ...s,
        instalado: s.npmPkg ? instaladosRaw.npm.includes(s.npmPkg) : Boolean(s.uvPkg && instaladosRaw.uv.includes(s.uvPkg)),
      }));
      const data = { curados, vivos, servidoresInstalados, _instaladosRaw: instaladosRaw };
      mcpServersCache = { at: Date.now(), data };
      const { _instaladosRaw, ...resposta } = data;
      return sendJson(res, 200, { success: true, ...resposta }, allowedOrigin);
    }

    // Instala / desinstala um servidor MCP do catálogo num terminal VISÍVEL.
    // Mesma política dos agentes CLI: nada roda sem o clique do usuário.
    if (path === "/mcp-servers/install" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      const body = await readBody(req, 4 * 1024);
      const id = String(body.id || "");
      const item = MCPSERVERS_CURADOS.find((s) => s.id === id);
      if (!item) return sendJson(res, 400, { success: false, output: "Servidor não está no catálogo: " + id }, allowedOrigin);
      const acao = String(body.acao || "install");
      if (!["install", "uninstall"].includes(acao)) return sendJson(res, 400, { success: false, output: "Ação inválida: " + acao }, allowedOrigin);
      const pkg = item.npmPkg || item.uvPkg;
      if (!pkg) return sendJson(res, 400, { success: false, output: item.nome + " não tem gerenciador configurado; instal manualmente via " + (item.repo || "repositório") }, allowedOrigin);
      const gerenciador = item.npmPkg ? "npm" : "uv";
      const cmd = acao === "install"
        ? (item.npmPkg ? `npm install -g ${pkg}` : `uv tool install ${pkg}`)
        : (item.npmPkg ? `npm uninstall -g ${pkg}` : `uv tool uninstall ${pkg}`);
      const titulo = (acao === "install" ? "Instalando " : "Desinstalando ") + item.nome;
      const inner = `Set-Location -LiteralPath '${PROJECT_DIR.replace(/'/g, "''")}'; Write-Host '=== ${titulo} ===' -ForegroundColor Cyan; Write-Host '$> ${cmd}' -ForegroundColor DarkGray; ${cmd}`;
      const temWt = spawnSync("cmd", ["/c", "where", "wt"], { windowsHide: true, timeout: 3000 }).status === 0;
      if (temWt) {
        spawn("cmd.exe", ["/c", "start", "", "wt.exe", "-d", PROJECT_DIR, "--", resolveShell(), "-NoLogo", "-NoExit", "-Command", inner], { windowsHide: true, detached: true, stdio: "ignore" }).unref();
      } else {
        spawn(resolveShell(), ["-NoLogo", "-NoExit", "-Command", inner], { cwd: PROJECT_DIR, detached: true, stdio: "ignore" }).unref();
      }
      mcpServersCache = { at: 0, data: null };
      return sendJson(res, 200, { success: true, output: "Terminal aberto: " + titulo.toLowerCase() + ". Acompanhe lá; depois ↻ Atualizar." }, allowedOrigin);
    }

    // Adiciona um servidor MCP (stdio) ao AnythingLLM por escolha explícita.
    if (path === "/anythingllm/mcp-add" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      const body = await readBody(req, 16 * 1024);
      const nome = String(body.nome || "").trim();
      // O servidor nunca confia no cliente para o comando: só entradas do
      // catálogo curado (procuradas pelo id) ganham exec/args aqui.
      const curado = MCPSERVERS_CURADOS.find((s) => s.id === String(body.id || "")) || null;
      const win = curado ? allmServerWinCmd(curado) : null;
      const command = String(win?.command || "").trim();
      let args = Array.isArray(win?.args) ? [...win.args] : [];
      if (!nome || nome.length > 80) return sendJson(res, 400, { success: false, output: "Nome do servidor inválido." }, allowedOrigin);
      if (!command) return sendJson(res, 400, { success: false, output: "Servidor sem comando executável." }, allowedOrigin);
      const allmCfg = ALLM_CONFIG_PATH();
      const atual = allmLerServidores();
      if (atual[nome] && body.force !== true) return sendJson(res, 409, { success: false, output: 'Servidor "' + nome + '" já existe no AnythingLLM (re-envie com force=true para sobrescrever).' }, allowedOrigin);
      const entry = { description: String(body.description || "Servidor MCP adicionado pelo Mestre do PC."), command, args };
      const env = {};
      if (curado?.envKey) {
        const valor = String(body.envValue || "").trim();
        if (valor) env[curado.envKey] = valor;
      }
      if (curado?.exec === "uvx" && !existsSync(join(process.env.USERPROFILE || "", ".local", "bin", "uvx.exe"))) {
        entry.description += " (requer uv/uvx instalado)";
      }
      if (Object.keys(env).length) entry.env = env;
      content.mcpServers = content.mcpServers && typeof content.mcpServers === "object" ? content.mcpServers : {};
      const atual2 = allmLerServidores();
      content.mcpServers = { ...content.mcpServers, ...atual2, [nome]: entry };
      writeFileSync(allmCfg, JSON.stringify(content, null, 2));
      try {
        await auditLog(AuditLevel.INFO, "anythingllm-mcp-servidor-adicionado", { nome });
      } catch { /* segue */ }
      return sendJson(res, 200, { success: true, output: '"' + nome + '" registrado no AnythingLLM. Recarregue o app para ele subir.', servidores: Object.keys(content.mcpServers) }, allowedOrigin);
    }

    if (path === "/open-terminal" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { success: false, output: "Cliente não autorizado." }, allowedOrigin);
      const body = await readBody(req, 16 * 1024);
      const agent = String(body.agent || "pwsh").toLowerCase();
      const allowedAgents = new Set(["pwsh", "llamacpp", ...CLI_AGENT_IDS]);
      if (!allowedAgents.has(agent)) {
        return sendJson(res, 400, { success: false, output: "Agente de terminal não permitido: " + agent }, allowedOrigin);
      }
      const conhecido = Array.isArray(cliAgentsCache.data) ? cliAgentsCache.data.find((item) => item.id === agent) : null;
      if (conhecido && conhecido.instalado === false) {
        const dica = conhecido.instalar ? " Instale em " + conhecido.instalar : "";
        return sendJson(res, 400, { success: false, output: (conhecido.nome || agent) + " não instalado." + dica }, allowedOrigin);
      }
      const opened = await launchConfirmedTerminal({
        agent,
        cwd: PROJECT_DIR,
        env: { ...process.env, MESTRE_PROJETO_PATH: PROJECT_DIR },
        exists: existsSync,
        io: pwshFs(),
        spawnImpl: spawn,
        scriptPath: join(PROJECT_DIR, "scripts", "cli-agents.ps1"),
      });
      if (!opened.ok) return sendJson(res, 500, { success: false, output: opened.message }, allowedOrigin);
      return sendJson(res, 200, { success: true, output: opened.message }, allowedOrigin);
    }

    // Notepad++ integration endpoint
    if (path === "/npp" && req.method === "POST") {
      if (!NPP_TOKEN) return sendJson(res, 501, { success: false, error: "Integração Notepad++ não configurada. Defina MESTRE_NPP_TOKEN." }, allowedOrigin);
      if (!isNppAuthorized(req)) return sendJson(res, 403, { success: false, error: "Cliente não autorizado." }, allowedOrigin);
      const body = await readBody(req, 64 * 1024);
      const action = (body.action || "").toString();
      if (!NPP_ALLOWED_ACTIONS.has(action)) {
        return sendJson(res, 400, { success: false, error: "Ação não permitida." }, allowedOrigin);
      }
      try {
        const output = await handleNppAction(action, body.payload || {});
        return sendJson(res, 200, { success: true, action, output }, allowedOrigin);
      } catch (e) {
        return sendJson(res, 500, { success: false, error: e.message }, allowedOrigin);
      }
    }

    // Proxy Ollama
    if (path === "/ollama/tags") return proxyOllamaJson("/api/tags", res, allowedOrigin);
    if (path === "/ollama/version") {
      if (!isAuthorized(req)) return sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
      return proxyOllamaJson("/api/version", res, allowedOrigin);
    }
    if (path === "/ollama/ps") {
      if (!isAuthorized(req)) return sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
      return proxyOllamaJson("/api/ps", res, allowedOrigin);
    }
    if (path === "/ollama/chat" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
      return proxyOllamaStream("/api/chat", req, res, allowedOrigin, 16 * 1024 * 1024, guardChatInjection);
    }
    if (path === "/ollama/pull" && req.method === "POST") {
      if (!isAuthorized(req)) return sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
      return proxyOllamaStream("/api/pull", req, res, allowedOrigin, 64 * 1024, guardLocalModelPull);
    }

    // Servir frontend estático
    // Login local compartilhado com o site público.
    if (path === "/login.html") {
      try {
        const html = await readFile(join(PROJECT_DIR, "dist", "site", "login.html"), "utf8");
        return sendHtml(res, req, html, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
        });
      } catch { return sendJson(res, 404, { error: "login.html não encontrado" }); }
    }

    if (path === "/" || path === "/index.html") {
      try {
        const html = (await readFile(join(__dirname, "index.html"), "utf8")).replaceAll("__APP_VERSION__", APP_VERSION);
        return sendHtml(res, req, html, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
        });
      } catch { return sendJson(res, 404, { error: "index.html não encontrado" }); }
    }
    // Marca fica na raiz do repo; PWA e scripts ficam em v10/.
    const rootStatic = {
      "/favicon.png": { type: "image/png", dir: PROJECT_DIR },
      "/logo-mestre-transparent.png": { type: "image/png", dir: PROJECT_DIR },
      "/icon-192.png": { type: "image/png", dir: __dirname },
      "/icon-512.png": { type: "image/png", dir: __dirname },
      "/sw.js": { type: "text/javascript; charset=utf-8", dir: __dirname },
      "/manifest.json": { type: "application/manifest+json; charset=utf-8", dir: __dirname },
      "/rede-dashboard.js": { type: "text/javascript; charset=utf-8", dir: __dirname },
      "/ui-tokens.css": { type: "text/css; charset=utf-8", dir: __dirname },
      "/session-client.js": { type: "text/javascript; charset=utf-8", dir: __dirname },
      "/aprovacoes-ui.js": { type: "text/javascript; charset=utf-8", dir: __dirname },
      "/aprovacoes-ui.css": { type: "text/css; charset=utf-8", dir: __dirname },
    };
    const staticFile = rootStatic[path];
    if (staticFile) {
      try {
        const buf = await readFile(join(staticFile.dir, path.slice(1)));
        res.writeHead(200, {
          "Content-Type": staticFile.type,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": staticFile.type.startsWith("image/")
            ? "public, max-age=604800, immutable"
            : "no-store",
        });
        return res.end(buf);
      } catch { return sendJson(res, 404, { error: "recurso não encontrado" }); }
    }

    // ===== NOVO V11.2: Páginas .html estáticas do diretório v10 (ex: /novidades-v11.html) =====
    // Regex restringe a um único nome de arquivo seguro (sem path traversal).
    if (req.method === "GET" && /^\/[a-z0-9-]+\.html$/i.test(path)) {
      try {
        const html = await readFile(join(__dirname, path.slice(1)), "utf8");
        // Só a página do Verificador Quântum pode ser embutida (iframe) pela própria UI do Mestre.
        const frameAncestors = path === "/auditoria-quantum.html" ? "'self'" : "'none'";
        return sendHtml(res, req, html, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors ${frameAncestors}; base-uri 'none'; form-action 'none'`,
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
        });
      } catch { return sendJson(res, 404, { error: "página não encontrada" }); }
    }

    // ===== NOVO: Servir recursos estáticos do módulo de chat (/chat/*) =====
    if (req.method === "GET" && path.startsWith("/chat/")) {
      const relative = path.slice("/chat/".length);
      // Bloqueia path traversal (..) e caracteres perigosos.
      if (!relative || /\.{2,}|[\\<>|:"*?]|^\//.test(relative)) {
        return sendJson(res, 403, { error: "Caminho não permitido." });
      }
      const chatRoot = resolve(__dirname, "chat");
      const filePath = resolve(chatRoot, relative);
      if (!filePath.startsWith(chatRoot + sep)) {
        return sendJson(res, 403, { error: "Caminho não permitido." });
      }
      const ext = extname(filePath).toLowerCase();
      const mimeTypes = {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".md": "text/markdown; charset=utf-8",
        ".png": "image/png",
        ".jpg": "image/jpeg",
      };
      const contentType = mimeTypes[ext];
      if (!contentType) {
        return sendJson(res, 403, { error: "Extensão não permitida." });
      }
      try {
        const content = await readFile(filePath);
        const headers = {
          "Content-Type": contentType,
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
        };
        if (ext === ".js" || ext === ".css" || ext === ".html") {
          headers["Cache-Control"] = "no-store";
        } else {
          headers["Cache-Control"] = "public, max-age=604800, immutable";
        }
        if (ext === ".html") {
          headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
          return sendHtml(res, req, content.toString("utf8"), headers);
        }
        res.writeHead(200, headers);
        return res.end(content);
      } catch { return sendJson(res, 404, { error: "recurso do chat não encontrado" }); }
    }

    // ===== Servir recursos estáticos do chat-integrado (/chat-integrado/*) =====
    if (req.method === "GET" && path.startsWith("/chat-integrado/")) {
      const relative = path.slice("/chat-integrado/".length);
      if (!relative || /\.{2,}|[\\<>|:"*?]|^\//.test(relative)) {
        return sendJson(res, 403, { error: "Caminho não permitido." });
      }
      const ciRoot = resolve(__dirname, "chat-integrado");
      const filePath = resolve(ciRoot, relative);
      if (!filePath.startsWith(ciRoot + sep)) {
        return sendJson(res, 403, { error: "Caminho não permitido." });
      }
      const ext = extname(filePath).toLowerCase();
      const mimeTypes = {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".svg": "image/svg+xml",
      };
      const contentType = mimeTypes[ext];
      if (!contentType) {
        return sendJson(res, 403, { error: "Extensão não permitida." });
      }
      try {
        const content = await readFile(filePath);
        const headers = {
          "Content-Type": contentType,
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
        };
        if (ext === ".html") {
          headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
          return sendHtml(res, req, content.toString("utf8"), headers);
        }
        res.writeHead(200, headers);
        return res.end(content);
      } catch { return sendJson(res, 404, { error: "recurso do chat-integrado não encontrado" }); }
    }

    // ===== NOVO V11.2: SPA fallback — rotas de seção (ex: /8.diagnostico) servem index.html =====
    if (path === "/mobile" || path.startsWith("/mobile/")) {
      return sendJson(res, 404, { success: false, output: "Versão mobile removida." }, allowedOrigin);
    }
    // Rotas de API acima já retornaram; qualquer GET sem extensão de arquivo é rota de seção.
    if (req.method === "GET" && !path.includes(".")) {
      try {
        const html = (await readFile(join(__dirname, "index.html"), "utf8")).replaceAll("__APP_VERSION__", APP_VERSION);
        return sendHtml(res, req, html, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
        });
      } catch { return sendJson(res, 404, { error: "index.html não encontrado" }); }
    }

    sendJson(res, 404, { success: false, output: "Rota não encontrada." });
  } catch (e) {
    sendJson(res, 500, { error: e.message });
  }
});

server.listen(PORT, HOST, async () => {
  console.log(`Mestre do PC V10 - Launcher ativo em http://${HOST}:${PORT}`);
  console.log("Sessão do dashboard: token aleatório desta execução (não é gravado em disco).");
  console.log(`Operações cadastradas: ${allowedOperations.length}; templates: ${allowedTemplates.length}`);
  isElevated = await detectarElevacao();
  console.log(`Elevação: ${isElevated ? "Administrador" : "usuário comum (comandos de admin pedem o UAC um a um)"}`);
  if (isElevated) {
    console.warn("[SEGURANÇA] O launcher está rodando como administrador. Qualquer programa deste usuário que consiga o token de sessão roda comandos como admin sem UAC. Registre a tarefa de novo com scripts\\Register-MestreTask.ps1 (agora RunLevel Limited) e reinicie o launcher.");
    try { await auditLog(AuditLevel.SECURITY, "launcher-elevado", { msg: "launcher rodando como administrador" }); } catch { /* segue */ }
  }
  console.log(`Ollama proxy -> ${OLLAMA_URL}`);
  console.log(`Extensão do navegador: ${EXTENSION_TOKEN ? "habilitada" : "desabilitada (defina MESTRE_EXTENSION_TOKEN)"}`);
  console.log(`Notepad++: ${NPP_TOKEN ? "habilitado" : "desabilitado (defina MESTRE_NPP_TOKEN)"}`);
  console.log(`Dashboard /status | Streaming /ollama/chat | Notepad++ /npp`);
});

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.completedAt && now - job.completedAt >= JOB_RETENTION_MS) jobs.delete(id);
  }
}, 60_000);
cleanupTimer.unref();
