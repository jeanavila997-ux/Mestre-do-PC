#!/usr/bin/env node
// Monitor de marca do Mestre do PC.
//
// Coleta índice (SerpApi), notícias, Certificate Transparency, DNS, TLS e
// headers HTTP; compara com o snapshot anterior e grava alertas + relatório.
//
// Uso:
//   node scripts/brand-monitor.mjs run
//   node scripts/brand-monitor.mjs status
//
// Config: config/brand-monitor.json
// Estado: v10/data/brand-monitor/ (ignorado pelo Git)
// Docs: docs/BRAND-MONITOR.md

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import tls from "node:tls";

import { buildSearchUrl, fetchJson, loadKey, normalizeResults } from "./serpapi.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_CONFIG = join(ROOT, "config", "brand-monitor.json");
export const DEFAULT_DATA_DIR = join(ROOT, "v10", "data", "brand-monitor");
const USER_AGENT = "MestreDoPC-BrandMonitor/1.0";

const SECURITY_HEADERS = [
  ["strict-transport-security", "HSTS"],
  ["content-security-policy", "CSP"],
  ["x-content-type-options", "X-Content-Type-Options"],
  ["x-frame-options", "X-Frame-Options"],
  ["referrer-policy", "Referrer-Policy"],
  ["permissions-policy", "Permissions-Policy"],
];

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function decodeHtml(text) {
  return String(text || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function parseArgs(argv) {
  const options = {
    config: DEFAULT_CONFIG,
    dataDir: DEFAULT_DATA_DIR,
    offline: false,
    quiet: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Falta valor para ${arg}.`);
      return argv[++i];
    };
    switch (arg) {
      case "--config":
        options.config = next();
        break;
      case "--data-dir":
        options.dataDir = next();
        break;
      case "--offline":
        options.offline = true;
        break;
      case "--quiet":
        options.quiet = true;
        break;
      case "--json":
        options.json = true;
        break;
      case "-h":
      case "--help":
        options.help = true;
        break;
      default:
        throw new Error(`Opção desconhecida: ${arg}.`);
    }
  }
  return options;
}

export function loadConfig(path = DEFAULT_CONFIG) {
  if (!existsSync(path)) throw new Error(`Config não encontrada: ${path}`);
  const raw = readJson(path);
  if (!raw.brand || !Array.isArray(raw.primaryDomains) || raw.primaryDomains.length === 0) {
    throw new Error("Config inválida: brand e primaryDomains são obrigatórios.");
  }
  return {
    brand: String(raw.brand),
    primaryDomains: raw.primaryDomains.map(String),
    ownedDomains: (raw.ownedDomains || raw.primaryDomains).map(String),
    variantDomains: (raw.variantDomains || []).map(String),
    serpQueries: normalizeQueries(raw.serpQueries),
    newsQueries: normalizeQueries(raw.newsQueries),
    maxResultsPerQuery: Math.min(100, Math.max(1, Number(raw.maxResultsPerQuery) || 10)),
    timeoutMs: Math.min(120_000, Math.max(3_000, Number(raw.timeoutMs) || 20_000)),
    keepSnapshots: Math.min(365, Math.max(1, Number(raw.keepSnapshots) || 30)),
  };
}

async function doh(name, type, timeoutMs) {
  const url = `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return { status: -1, answers: [], ad: false, error: `HTTP ${response.status}` };
    const data = await response.json();
    return {
      status: Number(data.Status ?? -1),
      answers: (data.Answer || []).map((answer) => String(answer.data)),
      ad: !!data.AD,
    };
  } catch (error) {
    return { status: -1, answers: [], ad: false, error: error.message };
  }
}

/** Avalia headers de segurança HTTP. Função pura para testes. */
export function evaluateSecurity(headers = {}) {
  const lower = {};
  for (const [key, value] of Object.entries(headers)) lower[key.toLowerCase()] = value;
  const missing = [];
  for (const [key, label] of SECURITY_HEADERS) {
    if (!lower[key]) missing.push(label);
  }
  const csp = lower["content-security-policy"] || "";
  const cspWeak = !!csp && !/(default-src|script-src)/i.test(csp);
  if (cspWeak) missing.push("CSP forte (default-src/script-src)");
  return {
    missing,
    cspWeak,
    poweredBy: lower["x-powered-by"] || "",
  };
}

/** Score 0–100 de postura (headers, e-mail, CAA, DNSSEC). Função pura. */
export function computeScore({ security = { missing: [] }, dmarcPolicy = "", caa = false, dnssec = false, poweredBy = "" } = {}) {
  const missing = new Set(security.missing || []);
  let score = 100;
  if (missing.has("HSTS")) score -= 12;
  if (missing.has("X-Content-Type-Options")) score -= 8;
  if (missing.has("X-Frame-Options")) score -= 8;
  if (missing.has("Referrer-Policy")) score -= 8;
  if (missing.has("Permissions-Policy")) score -= 4;
  if (missing.has("CSP")) score -= 12;
  else if (missing.has("CSP forte (default-src/script-src)")) score -= 12;

  const dmarc = String(dmarcPolicy || "").toLowerCase();
  if (!dmarc) score -= 15;
  else if (dmarc === "none") score -= 12;
  else if (dmarc === "quarantine") score -= 4;

  if (!caa) score -= 8;
  if (!dnssec) score -= 4;
  if (poweredBy) score -= 4;
  return Math.max(0, Math.min(100, score));
}

export async function collectDns(config, timeoutMs) {
  const dns = {};
  for (const domain of config.primaryDomains) {
    const record = { variant: false, types: {} };
    for (const type of ["A", "AAAA", "NS", "MX", "CAA", "DS"]) {
      const result = await doh(domain, type, timeoutMs);
      record.types[type] = result.answers;
    }
    const txt = await doh(domain, "TXT", timeoutMs);
    const dmarc = await doh(`_dmarc.${domain}`, "TXT", timeoutMs);
    const dmarcRecord = dmarc.answers.find((value) => /v=DMARC1/i.test(value)) || "";
    record.a = record.types.A;
    record.aaaa = record.types.AAAA;
    record.ns = record.types.NS;
    record.mx = record.types.MX;
    record.caa = record.types.CAA;
    record.ds = record.types.DS;
    record.spf = txt.answers.find((value) => /v=spf1/i.test(value)) || "";
    record.dmarc = dmarcRecord;
    record.dmarcPolicy = (/p\s*=\s*(none|quarantine|reject)/i.exec(dmarcRecord)?.[1] || "").toLowerCase();
    record.dnssec = record.ds.length > 0;
    record.ad = txt.ad || false;
    dns[domain] = record;
  }

  for (const domain of config.variantDomains) {
    if (config.primaryDomains.includes(domain)) continue;
    const ns = await doh(domain, "NS", timeoutMs);
    const a = await doh(domain, "A", timeoutMs);
    const status = ns.status === 3 || a.status === 3
      ? "free"
      : ns.status === 0 || a.status === 0
        ? "registered"
        : "unknown";
    dns[domain] = { variant: true, status, ns: ns.answers, a: a.answers };
  }
  return dns;
}

export function collectTls(host, timeoutMs) {
  return new Promise((resolvePromise) => {
    const socket = tls.connect({ host, servername: host, port: 443, rejectUnauthorized: false });
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { }
      resolvePromise(value);
    };
    socket.setTimeout(timeoutMs, () => finish({ error: "timeout" }));
    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate() || {};
      finish({
        authorized: socket.authorized,
        protocol: socket.getProtocol(),
        issuer: cert.issuer?.O || cert.issuer?.CN || "",
        issuerCn: cert.issuer?.CN || "",
        validFrom: cert.valid_from || "",
        validTo: cert.valid_to || "",
        san: String(cert.subjectaltname || "").split(/,\s*/).filter(Boolean).sort(),
      });
    });
    socket.once("error", (error) => finish({ error: error.message }));
  });
}

export async function collectHttp(domain, timeoutMs) {
  try {
    const response = await fetch(`https://${domain}/`, {
      redirect: "follow",
      headers: { accept: "text/html", "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const headers = {};
    for (const [key, value] of response.headers) headers[key.toLowerCase()] = value;
    let title = "";
    const length = Number(headers["content-length"] || 0);
    if (!length || length < 2_000_000) {
      const text = await response.text();
      title = decodeHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1] || "").trim().slice(0, 200);
    }
    const security = evaluateSecurity(headers);
    const picked = {};
    for (const key of [
      "server", "platform", "x-powered-by", "strict-transport-security",
      "content-security-policy", "x-content-type-options", "x-frame-options",
      "referrer-policy", "permissions-policy",
    ]) {
      if (headers[key]) picked[key] = headers[key];
    }
    return {
      status: response.status,
      finalUrl: response.url,
      title,
      server: headers.server || "",
      poweredBy: headers["x-powered-by"] || "",
      headers: picked,
      security,
    };
  } catch (error) {
    return { error: error.message };
  }
}

export async function collectCerts(domain, timeoutMs) {
  const url = `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(domain)}&include_subdomains=true&expand=dns_names`;
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return { error: `HTTP ${response.status}` };
    const data = await response.json();
    if (!Array.isArray(data)) return { error: "resposta inesperada do Cert Spotter" };
    const names = [...new Set(data.flatMap((item) => item.dns_names || []))].sort();
    const ids = data.map((item) => String(item.id)).sort();
    const newestNotBefore = data.map((item) => item.not_before).filter(Boolean).sort().at(-1) || "";
    return { count: data.length, names, ids, newestNotBefore };
  } catch (error) {
    return { error: error.message };
  }
}

export function normalizeQueries(queries = []) {
  return (queries || []).map((item) => {
    if (typeof item === "string") return { query: item, tbs: "" };
    if (!item || typeof item.query !== "string" || !item.query.trim()) {
      throw new Error("Consulta inválida na config (use string ou {query, tbs}).");
    }
    return { query: item.query, tbs: String(item.tbs || "") };
  });
}

async function collectSerp(config, key, { engine, queries }) {
  const output = {};
  for (const item of queries) {
    const query = item.query;
    try {
      const url = buildSearchUrl({
        key,
        query,
        engine,
        num: config.maxResultsPerQuery,
        gl: "br",
        hl: "pt-br",
        tbs: item.tbs,
      });
      const payload = await fetchJson(url, { timeoutMs: config.timeoutMs });
      output[query] = normalizeResults(payload, { engine, limit: config.maxResultsPerQuery });
    } catch (error) {
      const message = error.message || "";
      if (/hasn't returned any results|has not returned any results|no results/i.test(message)) {
        output[query] = { status: "sem resultados", total_results: 0, results: [] };
      } else {
        output[query] = { error: message };
      }
    }
    await sleep(200);
  }
  return output;
}

export function buildPosture(snapshot, config) {
  const posture = {};
  for (const domain of config.primaryDomains) {
    const dns = snapshot.dns[domain] || {};
    const http = snapshot.http[domain] || {};
    const security = http.security || { missing: [] };
    posture[domain] = {
      score: computeScore({
        security,
        dmarcPolicy: dns.dmarcPolicy,
        caa: (dns.caa || []).length > 0,
        dnssec: !!dns.dnssec,
        poweredBy: http.poweredBy,
      }),
      dmarc: dns.dmarcPolicy || "ausente",
      caa: (dns.caa || []).length > 0,
      dnssec: !!dns.dnssec,
      missing: security.missing || [],
      title: http.title || "",
      status: http.status ?? null,
      poweredBy: http.poweredBy || "",
    };
  }
  return posture;
}

export function buildFindings(snapshot, config) {
  const findings = [];
  for (const domain of config.primaryDomains) {
    const posture = snapshot.posture?.[domain];
    if (!posture) continue;
    if (!["quarantine", "reject"].includes(posture.dmarc)) {
      findings.push({ severity: "warn", kind: "email", message: `DMARC ${posture.dmarc} em ${domain}: e-mail pode ser falsificado.` });
    }
    if (!posture.caa) findings.push({ severity: "info", kind: "dns", message: `Sem CAA em ${domain}: qualquer CA pode emitir certificado.` });
    if (!posture.dnssec) findings.push({ severity: "info", kind: "dns", message: `Sem DNSSEC em ${domain}.` });
    if (posture.missing.length) findings.push({ severity: "info", kind: "http", message: `Headers ausentes em ${domain}: ${posture.missing.join(", ")}.` });
    if (!posture.title || /página padrão|default|coming soon|em construção/i.test(posture.title)) {
      findings.push({ severity: "info", kind: "content", message: `${domain} sem conteúdo próprio (título: "${posture.title || "vazio"}").` });
    }
    const site = snapshot.serp?.[`site:${domain}`];
    if (site && !site.error && (site.results || []).length === 0) {
      findings.push({ severity: "info", kind: "index", message: `${domain} não indexado no Google.` });
    }
  }
  for (const domain of config.variantDomains) {
    const variant = snapshot.dns?.[domain];
    if (!variant?.variant) continue;
    if (variant.status === "registered" && !config.ownedDomains.includes(domain)) {
      findings.push({ severity: "warn", kind: "variant", message: `Variante ${domain} registrada fora de ownedDomains (confirmar titularidade).` });
    }
  }
  return findings;
}

export async function collectSnapshot(config, { offline = false } = {}) {
  const snapshot = {
    version: 1,
    brand: config.brand,
    generatedAt: new Date().toISOString(),
    serp: {},
    news: {},
    dns: {},
    tls: {},
    http: {},
    certs: {},
  };

  if (!offline) {
    const key = loadKey();
    if (key) {
      snapshot.serp = await collectSerp(config, key, { engine: "google", queries: config.serpQueries });
      snapshot.news = await collectSerp(config, key, { engine: "google_news", queries: config.newsQueries });
    } else {
      snapshot.serp.__error = "SERPAPI_KEY ausente em .env.local";
    }
  }

  snapshot.dns = await collectDns(config, config.timeoutMs);
  for (const domain of config.primaryDomains) {
    snapshot.certs[domain] = await collectCerts(domain, config.timeoutMs);
  }
  const tlsHosts = [...config.primaryDomains, ...config.primaryDomains.map((domain) => `www.${domain}`)];
  for (const host of tlsHosts) {
    snapshot.tls[host] = await collectTls(host, config.timeoutMs);
  }
  for (const domain of config.primaryDomains) {
    snapshot.http[domain] = await collectHttp(domain, config.timeoutMs);
  }

  snapshot.posture = buildPosture(snapshot, config);
  snapshot.findings = buildFindings(snapshot, config);
  snapshot.score = snapshot.posture[config.primaryDomains[0]]?.score ?? 0;
  return snapshot;
}

function changedDnsValue(previous, next, key) {
  if (key === "dmarc" || key === "spf") return String(previous || "") !== String(next || "");
  return JSON.stringify(previous || []) !== JSON.stringify(next || []);
}

/** Compara dois snapshots e devolve apenas mudanças (alertas). Função pura. */
export function diffSnapshots(previous, next) {
  const alerts = [];
  if (!previous) return { baseline: true, alerts };
  // Queries são chaves de objeto; snapshots antigos (string) seguem compatíveis.
  const add = (severity, kind, message) => alerts.push({ severity, kind, message });

  for (const [section, label] of [["serp", "busca"], ["news", "notícia"]]) {
    const previousLinks = new Set();
    for (const data of Object.values(previous[section] || {})) {
      for (const result of data.results || []) if (result.link) previousLinks.add(result.link);
    }
    for (const [query, data] of Object.entries(next[section] || {})) {
      if (data.error) continue;
      for (const result of data.results || []) {
        if (result.link && !previousLinks.has(result.link)) {
          add("warn", section, `Novo resultado (${label}) para "${query}": ${result.title || result.link}`);
        }
      }
    }
  }

  for (const [domain, certs] of Object.entries(next.certs || {})) {
    const before = previous.certs?.[domain];
    if (!before || certs.error) continue;
    const previousNames = new Set(before.names || []);
    for (const name of certs.names || []) {
      if (!previousNames.has(name)) add("high", "cert", `Novo nome em certificado para ${domain}: ${name}`);
    }
    if ((certs.count || 0) > (before.count || 0) && (certs.names || []).every((name) => previousNames.has(name))) {
      add("warn", "cert", `Novo certificado emitido para ${domain} (${before.count}→${certs.count}).`);
    }
  }

  for (const [domain, record] of Object.entries(next.dns || {})) {
    const before = previous.dns?.[domain];
    if (!before) continue;
    if (record.variant) {
      if (before.status !== record.status) {
        add(record.status === "registered" ? "high" : "info", "variant", `Variante ${domain}: ${before.status} → ${record.status}.`);
      }
      continue;
    }
    for (const [key, severity] of [["A", "info"], ["AAAA", "info"], ["NS", "high"], ["CAA", "info"], ["DS", "info"], ["dmarc", "warn"], ["spf", "info"]]) {
      if (changedDnsValue(before[key], record[key], key)) add(severity, "dns", `DNS ${key} de ${domain} mudou.`);
    }
  }

  for (const [host, cert] of Object.entries(next.tls || {})) {
    const before = previous.tls?.[host];
    if (!before || cert.error) continue;
    if (before.validTo !== cert.validTo) add("info", "tls", `Certificado de ${host} mudou (${before.validTo} → ${cert.validTo}).`);
    const previousSan = new Set(before.san || []);
    for (const name of cert.san || []) {
      if (!previousSan.has(name)) add("warn", "tls", `Novo SAN em ${host}: ${name}.`);
    }
  }

  for (const [domain, http] of Object.entries(next.http || {})) {
    const before = previous.http?.[domain];
    if (!before || http.error) continue;
    if (before.status !== http.status) add("warn", "http", `HTTP de ${domain}: ${before.status} → ${http.status}.`);
    if ((before.title || "") !== (http.title || "")) add("info", "http", `Título de ${domain} mudou: "${before.title}" → "${http.title}".`);
    const previousMissing = new Set(before.security?.missing || []);
    for (const header of http.security?.missing || []) {
      if (!previousMissing.has(header)) add("warn", "http", `Header ausente em ${domain}: ${header}.`);
    }
  }

  if (typeof previous.score === "number" && typeof next.score === "number" && next.score < previous.score - 5) {
    add("warn", "score", `Score caiu de ${previous.score} para ${next.score}.`);
  }
  return { baseline: false, alerts };
}

export function countBySeverity(alerts = []) {
  return alerts.reduce((counts, alert) => {
    counts[alert.severity] = (counts[alert.severity] || 0) + 1;
    return counts;
  }, {});
}

function escapeCell(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function renderReport(snapshot, diff) {
  const alerts = diff?.alerts || snapshot.alerts || [];
  const counts = countBySeverity(alerts);
  const lines = [];
  lines.push(`# Monitor de marca — ${snapshot.brand}`);
  lines.push("");
  lines.push(`- Gerado: ${snapshot.generatedAt}`);
  lines.push(`- Score: **${snapshot.score}/100**`);
  lines.push(`- Baseline: ${diff?.baseline ? "sim (primeira execução)" : "não"}`);
  lines.push(`- Alertas: ${alerts.length}${alerts.length ? ` (high ${counts.high || 0}, warn ${counts.warn || 0}, info ${counts.info || 0})` : ""}`);
  lines.push("");

  lines.push("## Alertas");
  lines.push("");
  if (!alerts.length) lines.push("Nenhuma mudança detectada desde o último snapshot.");
  for (const alert of alerts) lines.push(`- **[${alert.severity.toUpperCase()}]** ${alert.message}`);
  lines.push("");

  lines.push("## Achados permanentes");
  lines.push("");
  if (!(snapshot.findings || []).length) lines.push("Nenhum achado.");
  for (const finding of snapshot.findings || []) lines.push(`- **[${finding.severity.toUpperCase()}]** ${finding.message}`);
  lines.push("");

  lines.push("## Busca (SerpApi)");
  lines.push("");
  lines.push("| Consulta | Status | Total | Resultados |");
  lines.push("|---|---|---|---|");
  for (const [query, data] of Object.entries(snapshot.serp || {})) {
    if (query.startsWith("__")) continue;
    const status = data.error ? `erro: ${data.error}` : data.status || "ok";
    lines.push(`| ${escapeCell(query)} | ${escapeCell(status)} | ${data.total_results ?? "n/d"} | ${(data.results || []).length} |`);
  }
  for (const [query, data] of Object.entries(snapshot.news || {})) {
    const status = data.error ? `erro: ${data.error}` : data.status || "ok";
    lines.push(`| news: ${escapeCell(query)} | ${escapeCell(status)} | ${data.total_results ?? "n/d"} | ${(data.results || []).length} |`);
  }
  lines.push("");

  lines.push("## Domínios");
  lines.push("");
  lines.push("| Domínio | Status |");
  lines.push("|---|---|");
  for (const [domain, record] of Object.entries(snapshot.dns || {})) {
    if (record.variant) lines.push(`| ${escapeCell(domain)} | ${escapeCell(record.status)} |`);
  }
  lines.push("");

  lines.push("## Postura");
  lines.push("");
  lines.push("| Domínio | Score | DMARC | CAA | DNSSEC | Título | Headers ausentes |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const [domain, posture] of Object.entries(snapshot.posture || {})) {
    lines.push(`| ${escapeCell(domain)} | ${posture.score} | ${escapeCell(posture.dmarc)} | ${posture.caa ? "sim" : "não"} | ${posture.dnssec ? "sim" : "não"} | ${escapeCell(posture.title)} | ${escapeCell((posture.missing || []).join(", "))} |`);
  }
  lines.push("");

  lines.push("## Certificados");
  lines.push("");
  lines.push("| Domínio | Emissões | Nomes |");
  lines.push("|---|---|---|");
  for (const [domain, certs] of Object.entries(snapshot.certs || {})) {
    lines.push(`| ${escapeCell(domain)} | ${certs.error ? `erro: ${certs.error}` : certs.count} | ${escapeCell((certs.names || []).join(", "))} |`);
  }
  lines.push("");
  return lines.join("\n");
}

function snapshotPath(dataDir) {
  return join(dataDir, "snapshots");
}

function loadPrevious(dataDir) {
  const statePath = join(dataDir, "state.json");
  if (!existsSync(statePath)) return null;
  try {
    const state = readJson(statePath);
    if (!state.lastSnapshot) return null;
    const path = resolve(ROOT, state.lastSnapshot);
    return existsSync(path) ? readJson(path) : null;
  } catch {
    return null;
  }
}

function pruneSnapshots(dataDir, keep) {
  const dir = snapshotPath(dataDir);
  if (!existsSync(dir)) return;
  const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  for (const name of files.slice(0, Math.max(0, files.length - keep))) {
    try { rmSync(join(dir, name)); } catch { }
  }
}

export async function runMonitor(options) {
  const config = loadConfig(options.config);
  const dataDir = resolve(options.dataDir);
  const previous = loadPrevious(dataDir);
  const snapshot = await collectSnapshot(config, { offline: options.offline });
  const diff = diffSnapshots(previous, snapshot);
  snapshot.alerts = diff.alerts;
  snapshot.baseline = !!diff.baseline;

  mkdirSync(snapshotPath(dataDir), { recursive: true });
  const fileName = snapshot.generatedAt.replace(/[:.]/g, "-") + ".json";
  const filePath = join(snapshotPath(dataDir), fileName);
  writeFileSync(filePath, JSON.stringify(snapshot, null, 2));

  const state = {
    version: 1,
    brand: config.brand,
    lastRunAt: snapshot.generatedAt,
    lastSnapshot: relative(ROOT, filePath).replaceAll("\\", "/"),
    score: snapshot.score,
    baseline: snapshot.baseline,
    alerts: diff.alerts,
    alertCounts: countBySeverity(diff.alerts),
    findings: snapshot.findings,
  };
  writeFileSync(join(dataDir, "state.json"), JSON.stringify(state, null, 2));

  const report = renderReport(snapshot, diff);
  writeFileSync(join(dataDir, "latest.md"), report);
  pruneSnapshots(dataDir, config.keepSnapshots);

  if (options.json) {
    console.log(JSON.stringify({ state, snapshot }, null, 2));
  } else if (options.quiet) {
    console.log(`brand=${config.brand} score=${snapshot.score} alerts=${diff.alerts.length} baseline=${snapshot.baseline} snapshot=${state.lastSnapshot}`);
  } else {
    console.log(report);
  }
  return { state, snapshot };
}

function showStatus(options) {
  const dataDir = resolve(options.dataDir);
  const statePath = join(dataDir, "state.json");
  if (!existsSync(statePath)) {
    console.log("Monitor de marca ainda não rodou. Execute: node scripts/brand-monitor.mjs run");
    return;
  }
  const state = readJson(statePath);
  if (options.json) {
    console.log(JSON.stringify(state, null, 2));
    return;
  }
  console.log(`Marca: ${state.brand}`);
  console.log(`Última execução: ${state.lastRunAt}`);
  console.log(`Score: ${state.score}/100`);
  console.log(`Snapshot: ${state.lastSnapshot}`);
  console.log(`Alertas: ${(state.alerts || []).length} (high ${state.alertCounts?.high || 0}, warn ${state.alertCounts?.warn || 0}, info ${state.alertCounts?.info || 0})`);
  for (const alert of state.alerts || []) console.log(`- [${alert.severity.toUpperCase()}] ${alert.message}`);
  if (!(state.alerts || []).length) console.log("- nenhuma mudança desde o snapshot anterior");
  console.log(`Relatório: ${join(dataDir, "latest.md")}`);
}

function printHelp() {
  console.log(`Monitor de marca — Mestre do PC

Uso:
  node scripts/brand-monitor.mjs run [opções]
  node scripts/brand-monitor.mjs status [opções]

Opções:
  --config <arquivo>    Config (padrão: config/brand-monitor.json)
  --data-dir <pasta>    Estado/snapshots (padrão: v10/data/brand-monitor)
  --offline             Não chama a SerpApi (DNS/TLS/CT/HTTP continuam)
  --quiet               Uma linha de resumo (para tarefa agendada)
  --json                Saída JSON completa
  -h, --help            Esta ajuda

Cada execução consome 4 buscas da SerpApi (3 Google + 1 News).
Docs: docs/BRAND-MONITOR.md`);
}

export async function main(argv = process.argv.slice(2)) {
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "run";
  const options = parseArgs(command === "run" || command === "status" ? argv.slice(1) : argv);
  if (options.help || !["run", "status"].includes(command)) {
    printHelp();
    return;
  }
  if (command === "status") {
    showStatus(options);
    return;
  }
  await runMonitor(options);
}

const invokedDirectly =
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  main().catch((error) => {
    console.error(`[brand-monitor] ${error.message}`);
    process.exit(1);
  });
}
