#!/usr/bin/env node
// SerpApi — busca web e threat intelligence para o Mestre do PC.
// Zero dependências: usa fetch nativo (Node >= 22).
//
// Chave: SERPAPI_KEY no ambiente ou em .env.local (nunca versionado).
// Docs: docs/SERPAPI.md

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ENV_FILE = join(ROOT, ".env.local");
const SEARCH_ENDPOINT = "https://serpapi.com/search.json";
const ACCOUNT_ENDPOINT = "https://serpapi.com/account.json";
const TIMEOUT_MS = 30_000;

export const ENGINES = new Set([
  "google",
  "google_news",
  "bing",
  "duckduckgo",
  "google_scholar",
]);

const DEVICES = new Set(["desktop", "mobile", "tablet"]);

/** Lê NAME=valor de um texto .env, ignorando comentários e aspas externas. */
export function parseEnvValue(text, name) {
  const re = new RegExp(`^\\s*${name}\\s*=\\s*(.*)$`);
  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith("#")) continue;
    const match = re.exec(line);
    if (!match) continue;
    let value = match[1].trim();
    const first = value[0];
    const last = value.at(-1);
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      value = value.slice(1, -1);
    }
    return value;
  }
  return "";
}

/** Prioridade: variável de ambiente, depois .env.local. */
export function loadKey({ env = process.env, envFile = ENV_FILE } = {}) {
  const fromEnv = (env.SERPAPI_KEY || "").trim();
  if (fromEnv) return fromEnv;
  if (!existsSync(envFile)) return "";
  return parseEnvValue(readFileSync(envFile, "utf8"), "SERPAPI_KEY").trim();
}

/** Monta a URL de /search.json validando todos os campos. */
export function buildSearchUrl({
  key,
  query,
  engine = "google",
  num = 10,
  gl = "br",
  hl = "pt-br",
  tbs = "",
  device = "",
} = {}) {
  if (typeof key !== "string" || key.trim() === "") {
    throw new Error("SERPAPI_KEY ausente.");
  }
  if (typeof query !== "string" || query.trim() === "") {
    throw new Error("Consulta vazia.");
  }
  if (query.length > 500) throw new Error("Consulta longa demais (máx. 500).");
  if (!ENGINES.has(engine)) throw new Error(`Engine inválida: ${engine}.`);
  if (!Number.isInteger(num) || num < 1 || num > 100) {
    throw new Error("num deve ser inteiro entre 1 e 100.");
  }
  if (!/^[a-z]{2}$/.test(gl)) throw new Error("gl deve ter 2 letras (ex.: br).");
  if (!/^[a-z]{2}(?:-[a-z]{2})?$/.test(hl)) {
    throw new Error("hl deve ser idioma ou idioma-região (ex.: pt-br).");
  }
  if (tbs && !/^[A-Za-z0-9_,:.-]{1,64}$/.test(tbs)) {
    throw new Error("tbs inválido.");
  }
  if (device && !DEVICES.has(device)) throw new Error(`device inválido: ${device}.`);

  const url = new URL(SEARCH_ENDPOINT);
  url.searchParams.set("api_key", key.trim());
  url.searchParams.set("engine", engine);
  url.searchParams.set("q", query);
  url.searchParams.set("num", String(num));
  url.searchParams.set("gl", gl);
  url.searchParams.set("hl", hl);
  if (tbs) url.searchParams.set("tbs", tbs);
  if (device) url.searchParams.set("device", device);
  return url.toString();
}

/** Esconde a chave em URLs exibidas/logadas. */
export function redactUrl(url) {
  const parsed = new URL(url);
  if (parsed.searchParams.has("api_key")) {
    parsed.searchParams.set("api_key", "***");
  }
  return parsed.toString();
}

/** Remove campos secretos de respostas que possam ecoar a chave. */
export function redactPayload(payload) {
  if (!payload || typeof payload !== "object") return payload;
  const safe = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key === "api_key") continue;
    safe[key] = value;
  }
  return safe;
}

/** Converte a resposta da SerpApi em um JSON enxuto para o assistente. */
export function normalizeResults(payload, { engine = "google", limit = 10 } = {}) {
  if (!payload || typeof payload !== "object") {
    return { error: "Resposta inválida da SerpApi." };
  }
  if (payload.error) return { error: String(payload.error) };

  const raw =
    payload.news_results ||
    payload.organic_results ||
    payload.local_results ||
    [];

  const results = [];
  for (const item of raw) {
    if (results.length >= limit) break;
    if (!item || typeof item !== "object") continue;
    const title = item.title || "";
    const link = item.link || item.url || "";
    if (!title && !link) continue;
    const row = { title, link };
    const snippet = item.snippet || item.description;
    if (snippet) row.snippet = snippet;
    if (item.date) row.date = item.date;
    if (item.source) {
      row.source = typeof item.source === "string" ? item.source : item.source.name;
    }
    results.push(row);
  }

  const out = {
    engine,
    query: payload.search_parameters?.q || "",
    status: payload.search_metadata?.status || "OK",
    results,
  };
  if (payload.search_information?.total_results != null) {
    out.total_results = payload.search_information.total_results;
  }
  if (payload.search_metadata?.total_time_taken != null) {
    out.time = payload.search_metadata.total_time_taken;
  }

  const box = payload.answer_box;
  if (box && typeof box === "object") {
    out.answer_box = {};
    for (const field of ["title", "answer", "snippet", "link"]) {
      if (box[field]) out.answer_box[field] = box[field];
    }
  }

  const kg = payload.knowledge_graph;
  if (kg && typeof kg === "object") {
    out.knowledge_graph = {};
    for (const field of ["title", "description", "website", "type"]) {
      if (kg[field]) out.knowledge_graph[field] = kg[field];
    }
  }

  return out;
}

export async function fetchJson(url, { timeoutMs = TIMEOUT_MS } = {}) {
  let response;
  try {
    response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new Error(`Falha de rede ao chamar a SerpApi: ${error.message}`);
  }

  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`SerpApi respondeu HTTP ${response.status} sem JSON.`);
  }
  if (!response.ok || data.error) {
    throw new Error(`SerpApi HTTP ${response.status}: ${data.error || "erro desconhecido"}`);
  }
  return data;
}

export function parseArgs(argv) {
  const options = {
    engine: "google",
    num: 10,
    gl: "br",
    hl: "pt-br",
    account: false,
    raw: false,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Falta valor para ${arg}.`);
      return argv[++i];
    };
    switch (arg) {
      case "-q":
      case "--query":
        options.query = next();
        break;
      case "-e":
      case "--engine":
        options.engine = next();
        break;
      case "-n":
      case "--num":
        options.num = Number(next());
        break;
      case "--gl":
        options.gl = next();
        break;
      case "--hl":
        options.hl = next();
        break;
      case "--tbs":
        options.tbs = next();
        break;
      case "--device":
        options.device = next();
        break;
      case "--account":
        options.account = true;
        break;
      case "--json":
        options.raw = true;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "-h":
      case "--help":
        options.help = true;
        break;
      default:
        if (arg.startsWith("-")) throw new Error(`Opção desconhecida: ${arg}.`);
        if (!options.query) options.query = arg;
        else throw new Error(`Argumento extra: ${arg}.`);
    }
  }
  return options;
}

function printHelp() {
  console.log(`SerpApi — busca web / threat intel (Mestre do PC)

Uso:
  node scripts/serpapi.mjs -q "consulta" [opções]
  node scripts/serpapi.mjs --account
  node scripts/serpapi.mjs -q "consulta" --dry-run

Opções:
  -q, --query <texto>    Consulta (obrigatória, exceto --account)
  -e, --engine <nome>    google | google_news | bing | duckduckgo | google_scholar
  -n, --num <1..100>     Resultados desejados (padrão 10)
      --gl <xx>          País (padrão br)
      --hl <xx[-xx]>     Idioma (padrão pt-br)
      --tbs <filtro>     Filtro do Google (ex.: qdr:d)
      --device <tipo>    desktop | mobile | tablet
      --account          Plano e cota da conta (não consome busca)
      --json             Resposta bruta da SerpApi
      --dry-run          Mostra a URL sem chamar a API
  -h, --help             Esta ajuda

Chave: SERPAPI_KEY no ambiente ou em .env.local.
Docs: docs/SERPAPI.md`);
}

function fail(message, code = 1) {
  console.error(`[serpapi] ${message}`);
  process.exit(code);
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) {
    printHelp();
    return;
  }

  const key = loadKey();

  if (options.account) {
    if (!key) fail("SERPAPI_KEY não configurada. Veja docs/SERPAPI.md.", 2);
    const url = new URL(ACCOUNT_ENDPOINT);
    url.searchParams.set("api_key", key);
    const data = await fetchJson(url.toString());
    console.log(JSON.stringify(redactPayload(data), null, 2));
    return;
  }

  if (!options.query || options.query.trim() === "") {
    printHelp();
    fail("Informe uma consulta com -q/--query.", 2);
  }

  if (options.dryRun) {
    const url = buildSearchUrl({ key: key || "CHAVE_NAO_CONFIGURADA", ...options });
    console.log(JSON.stringify({ engine: options.engine, query: options.query, url: redactUrl(url) }, null, 2));
    return;
  }

  if (!key) fail("SERPAPI_KEY não configurada. Veja docs/SERPAPI.md.", 2);

  const url = buildSearchUrl({ key, ...options });
  const payload = await fetchJson(url);
  const output = options.raw ? redactPayload(payload) : normalizeResults(payload, { engine: options.engine, limit: options.num });
  console.log(JSON.stringify(output, null, 2));
}

const invokedDirectly =
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  main().catch((error) => fail(error.message));
}
