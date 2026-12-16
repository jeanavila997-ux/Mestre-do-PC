/**
 * Cliente do Canva MCP oficial para o Chat Integrado.
 * OAuth é por usuário; o segredo do app fica no ambiente/.env.local e os tokens
 * da conta permanecem apenas em memória enquanto o launcher está ativo.
 */

import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const CANVA_MCP_URL = "https://api.canva.com/connect/v1/mcp";
const CALLBACK_URL = process.env.MESTRE_CANVA_REDIRECT_URI || "http://127.0.0.1:7777/api/canva/callback";
const PROJECT_ENV_PATH = process.env.MESTRE_ENV_LOCAL_PATH || join(fileURLToPath(new URL("../..", import.meta.url)), ".env.local");
let tokenCache = null;
let current = null;
let connectPromise = null;

const READ_ONLY_CANVA_TOOLS = new Set([
  "search-designs", "get-design", "get-design-content", "get-design-pages", "get-presenter-notes",
  "get-design-thumbnail", "get-export-formats", "resolve-shortlink", "get-assets",
  "get-brand-template-dataset", "get-design-dataset", "list-brand-kits", "search-brand-templates",
  "search-folders", "list-folder-items", "list-comments", "list-replies",
  "get-create-design-async-job", "get-generate-image-job", "get-separate-image-layers-job", "help",
]);

async function getLocalSecret(key) {
  if (process.env[key]) return process.env[key];
  try {
    const text = await readFile(PROJECT_ENV_PATH, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*?)\\s*$`));
      if (!match) continue;
      const value = match[1].replace(/^(["'])(.*)\1$/, "$2");
      return value || "";
    }
  } catch { /* o arquivo é opcional */ }
  return "";
}

async function getCredentials() {
  const [clientId, clientSecret] = await Promise.all([
    getLocalSecret("MESTRE_CANVA_CLIENT_ID"),
    getLocalSecret("MESTRE_CANVA_CLIENT_SECRET"),
  ]);
  return { clientId, clientSecret, configured: Boolean(clientId && clientSecret) };
}

async function readTokens() {
  return tokenCache;
}

async function saveTokens(tokens) {
  tokenCache = tokens;
}

function createOAuthProvider(credentials, pending) {
  return {
    get redirectUrl() { return CALLBACK_URL; },
    get clientMetadata() {
      return {
        redirect_uris: [CALLBACK_URL],
        client_name: "Mestre do PC",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      };
    },
    state() {
      pending.state = randomBytes(32).toString("base64url");
      pending.createdAt = Date.now();
      return pending.state;
    },
    async clientInformation() {
      return { client_id: credentials.clientId, client_secret: credentials.clientSecret };
    },
    tokens: readTokens,
    saveTokens,
    saveCodeVerifier(verifier) { pending.codeVerifier = verifier; },
    codeVerifier() {
      if (!pending.codeVerifier) throw new Error("Verificador OAuth do Canva ausente.");
      return pending.codeVerifier;
    },
    redirectToAuthorization(url) {
      if (url.protocol !== "https:" || !(url.hostname === "canva.com" || url.hostname.endsWith(".canva.com"))) {
        throw new Error("O Canva retornou uma URL de autorização inesperada.");
      }
      pending.authorizationUrl = url.toString();
    },
  };
}

async function buildClient(credentials) {
  const pending = { state: "", codeVerifier: "", authorizationUrl: "" };
  const provider = createOAuthProvider(credentials, pending);
  const client = new Client({ name: "mestre-do-pc", version: "11.2.1" }, { capabilities: {} });
  const transport = new StreamableHTTPClientTransport(new URL(CANVA_MCP_URL), { authProvider: provider });
  return { client, transport, provider, pending, remoteTools: [] };
}

async function discoverCanvaTools(connection) {
  const tools = [];
  let cursor;
  for (let page = 0; page < 20; page++) {
    const result = await connection.client.listTools(cursor ? { cursor } : undefined);
    for (const tool of result.tools || []) {
      if (typeof tool.name !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(tool.name)) continue;
      tools.push(tool);
    }
    cursor = result.nextCursor;
    if (!cursor || tools.length >= 300) break;
  }
  connection.remoteTools = tools;
  return tools;
}

function publicTool(tool) {
  return {
    id: `canva__${tool.name}`,
    name: `canva__${tool.name}`,
    title: tool.title || tool.name.replace(/[_-]+/g, " "),
    description: tool.description || "Ferramenta oficial do Canva MCP.",
    category: "Canva",
    provider: "canva-mcp",
    inputSchema: tool.inputSchema || { type: "object", properties: {} },
    requiresConfirmation: !READ_ONLY_CANVA_TOOLS.has(tool.name),
  };
}

export async function getCanvaStatus() {
  const credentials = await getCredentials();
  const tokens = await readTokens();
  return {
    configured: credentials.configured,
    connected: Boolean(current?.remoteTools.length),
    authorizationPending: Boolean(current?.pending.authorizationUrl),
    tokenAvailable: Boolean(tokens),
    toolCount: current?.remoteTools.length || 0,
    redirectUri: CALLBACK_URL,
  };
}

export async function listCanvaTools() {
  return (current?.remoteTools || []).map(publicTool);
}

export async function connectCanva() {
  if (connectPromise) return connectPromise;
  connectPromise = (async () => {
    const credentials = await getCredentials();
    if (!credentials.configured) {
      return { configured: false, connected: false, redirectUri: CALLBACK_URL };
    }
    if (current?.remoteTools.length) return { ...(await getCanvaStatus()), authorizationUrl: "" };

    const connection = await buildClient(credentials);
    current = connection;
    try {
      await connection.client.connect(connection.transport);
      await discoverCanvaTools(connection);
      return { ...(await getCanvaStatus()), authorizationUrl: "" };
    } catch (error) {
      if (connection.pending.authorizationUrl) {
        return {
          configured: true,
          connected: false,
          redirectUri: CALLBACK_URL,
          authorizationUrl: connection.pending.authorizationUrl,
        };
      }
      current = null;
      await connection.transport.close().catch(() => {});
      throw error;
    }
  })();
  try { return await connectPromise; }
  finally { connectPromise = null; }
}

function sameSecret(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function completeCanvaOAuth(url) {
  const code = url.searchParams.get("code") || "";
  const returnedState = url.searchParams.get("state") || "";
  const connection = current;
  if (!connection || !connection.pending.authorizationUrl || connection.pending.completing
    || Date.now() - connection.pending.createdAt > 10 * 60 * 1000
    || !sameSecret(returnedState, connection.pending.state)) {
    throw new Error("Retorno OAuth inválido ou expirado. Inicie a conexão pelo painel do Mestre.");
  }

  if (url.searchParams.get("error")) {
    connection.pending.authorizationUrl = "";
    connection.pending.state = "";
    current = null;
    await connection.transport.close().catch(() => {});
    throw new Error("A autorização no Canva foi cancelada ou recusada.");
  }
  if (!code) throw new Error("O Canva não retornou um código de autorização válido.");

  connection.pending.completing = true;
  try {
    await connection.transport.finishAuth(code);
  } catch (error) {
    connection.pending.authorizationUrl = "";
    connection.pending.state = "";
    current = null;
    await connection.transport.close().catch(() => {});
    throw error;
  }
  connection.pending.authorizationUrl = "";
  connection.pending.state = "";
  connection.pending.codeVerifier = "";
  await connection.transport.close().catch(() => {});
  current = await buildClient(await getCredentials());
  await current.client.connect(current.transport);
  await discoverCanvaTools(current);
  return await getCanvaStatus();
}

export async function callCanvaTool(toolId, args = {}) {
  const connection = current;
  if (!connection?.remoteTools.length) throw new Error("Conecte sua conta Canva pelo painel de Ferramentas antes de usar os recursos do Canva.");
  const name = String(toolId || "").replace(/^canva__/, "");
  const tool = connection.remoteTools.find((entry) => entry.name === name);
  if (!tool) throw new Error("Ferramenta Canva não encontrada; atualize a conexão.");
  validateCanvaArguments(tool.inputSchema || {}, args);
  const isDesignGeneration = name === "create-design" || name === "generate-design";
  const result = await connection.client.callTool(
    { name, arguments: args && typeof args === "object" ? args : {} },
    undefined,
    isDesignGeneration ? { timeout: 90000, resetTimeoutOnProgress: true, maxTotalTimeout: 180000 } : undefined,
  );
  if (result.isError) {
    const detail = (result.content || []).filter((item) => item.type === "text").map((item) => item.text).join("\n");
    throw new Error(detail || `A ferramenta ${name} retornou um erro do Canva.`);
  }
  if (name === "create-design") return await waitForCanvaDesignJob(connection, result);
  return result;
}

function toolResultData(result) {
  if (result?.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
  for (const item of result?.content || []) {
    if (item.type !== "text" || typeof item.text !== "string") continue;
    try {
      const parsed = JSON.parse(item.text);
      if (parsed && typeof parsed === "object") return parsed;
    } catch { /* respostas de texto continuam visíveis no resultado original */ }
  }
  return null;
}

function boundedMs(policy, millisecondKeys, secondKeys, fallback, min, max) {
  for (const key of millisecondKeys) {
    const value = Number(policy?.[key]);
    if (Number.isFinite(value) && value > 0) return Math.max(min, Math.min(max, value));
  }
  for (const key of secondKeys) {
    const value = Number(policy?.[key]);
    if (Number.isFinite(value) && value > 0) return Math.max(min, Math.min(max, value * 1000));
  }
  return fallback;
}

function validateCanvaValue(value, schema, path = "argumento", depth = 0) {
  if (!schema || typeof schema !== "object" || depth > 12) return;
  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  const matches = (type) => type === "null" ? value === null
    : type === "array" ? Array.isArray(value)
      : type === "object" ? Boolean(value && typeof value === "object" && !Array.isArray(value))
        : type === "integer" ? Number.isInteger(value)
          : type === "number" ? typeof value === "number" && Number.isFinite(value)
            : type === "string" ? typeof value === "string"
              : type === "boolean" ? typeof value === "boolean" : true;
  if (types.length && !types.some(matches)) throw new Error(`Tipo inválido para ${path}; esperado ${types.join(" ou ")}.`);
  if (Array.isArray(schema.enum) && !schema.enum.some((item) => Object.is(item, value))) {
    throw new Error(`Valor fora das opções permitidas para ${path}.`);
  }
  if (typeof value === "string") {
    if (Number.isFinite(schema.minLength) && value.length < schema.minLength) throw new Error(`${path} está menor que o mínimo aceito.`);
    if (Number.isFinite(schema.maxLength) && value.length > schema.maxLength) throw new Error(`${path} excede o tamanho aceito.`);
  }
  if (typeof value === "number") {
    if (Number.isFinite(schema.minimum) && value < schema.minimum) throw new Error(`${path} é menor que o mínimo aceito.`);
    if (Number.isFinite(schema.maximum) && value > schema.maximum) throw new Error(`${path} excede o máximo aceito.`);
  }
  if (Array.isArray(value)) {
    if (Number.isFinite(schema.minItems) && value.length < schema.minItems) throw new Error(`${path} tem menos itens que o mínimo aceito.`);
    if (Number.isFinite(schema.maxItems) && value.length > schema.maxItems) throw new Error(`${path} excede o número de itens aceito.`);
    if (schema.items) value.forEach((item, index) => validateCanvaValue(item, schema.items, `${path}[${index}]`, depth + 1));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const properties = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
    for (const key of schema.required || []) {
      if (!(key in value)) throw new Error(`Campo obrigatório ausente: ${path}.${key}.`);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) if (!(key in properties)) throw new Error(`Campo não permitido: ${path}.${key}.`);
    }
    for (const [key, child] of Object.entries(value)) {
      if (properties[key]) validateCanvaValue(child, properties[key], `${path}.${key}`, depth + 1);
    }
  }
}

function validateCanvaArguments(schema, args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Os argumentos Canva devem ser um objeto JSON.");
  if (JSON.stringify(args).length > 128 * 1024) throw new Error("Os argumentos Canva excedem o limite de 128 KB.");
  validateCanvaValue(args, schema, "arguments");
}

async function waitForCanvaDesignJob(connection, initialResult) {
  const initial = toolResultData(initialResult);
  const jobId = initial?.job_id || initial?.jobId;
  const status = String(initial?.status || "").toLowerCase();
  if (!jobId || ["completed", "complete", "success", "succeeded"].includes(status)) return initialResult;

  const pollTool = connection.remoteTools.find((tool) => tool.name === "get-create-design-async-job");
  if (!pollTool) return { pending: true, job_id: jobId, continuation_token: initial?.continuation_token || "", status: status || "pending", message: "A geração segue no Canva, mas a ferramenta de consulta do job não está disponível." };

  const properties = pollTool.inputSchema?.properties || {};
  const idField = Object.keys(properties).find((key) => /job.*id|id.*job/i.test(key)) || "job_id";
  const continuationField = Object.keys(properties).find((key) => /continuation.*token|token.*continuation/i.test(key)) || "continuation_token";
  let continuationToken = initial?.continuation_token;
  if (!continuationToken) return { pending: true, job_id: jobId, status: status || "pending", message: "O Canva iniciou a geração, mas não retornou continuation_token para consultar o resultado." };
  let policy = initial?.polling_policy || {};
  const timeoutMs = boundedMs(policy, ["timeout_ms", "max_wait_ms"], ["timeout_seconds", "max_wait_seconds"], 300000, 60000, 300000);
  const deadline = Date.now() + timeoutMs;
  let latest = initialResult;

  while (Date.now() < deadline) {
    const waitMs = boundedMs(policy, ["wait_ms", "interval_ms", "poll_interval_ms"], ["wait_seconds", "interval_seconds", "poll_interval_seconds"], 15000, 500, 300000);
    if (Date.now() + waitMs > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    const pollArgs = { [idField]: jobId, [continuationField]: continuationToken };
    validateCanvaArguments(pollTool.inputSchema || {}, pollArgs);
    latest = await connection.client.callTool({ name: pollTool.name, arguments: pollArgs });
    if (latest.isError) {
      const detail = (latest.content || []).filter((item) => item.type === "text").map((item) => item.text).join("\n");
      throw new Error(detail || "O Canva falhou ao consultar o job de criação.");
    }
    const data = toolResultData(latest);
    const currentStatus = String(data?.status || "").toLowerCase();
    continuationToken = data?.continuation_token || continuationToken;
    policy = data?.polling_policy || policy;
    if (["completed", "complete", "success", "succeeded", "failed", "error", "cancelled", "canceled"].includes(currentStatus)) {
      return latest;
    }
  }

  const last = toolResultData(latest) || {};
  return {
    pending: true,
    job_id: jobId,
    continuation_token: continuationToken,
    status: last.status || "pending",
    message: "A criação continua em andamento no Canva. O job_id e o continuation_token permitem consultar get-create-design-async-job.",
    result: last,
  };
}

export async function disconnectCanva() {
  const old = current;
  current = null;
  tokenCache = null;
  if (old) await old.transport.close().catch(() => {});
  return { connected: false };
}
