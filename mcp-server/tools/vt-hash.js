/**
 * MOD-VT — Consultas hash-first ao VirusTotal via vt-cli (binário `vt`).
 *
 * CAMADA 1 (esta): calcula SHA-256 LOCAL do arquivo e consulta `vt file <hash>`
 * — só o hash sai da máquina; o arquivo NUNCA é transmitido. O upload
 * (`vt scan file`) é camada 2 opt-in e fica desativado no catálogo.
 *
 * Cota do plano gratuito: 4 req/min, 500/dia. Por isso:
 *  - cache em disco com TTL 24 h (v10/data/vt-cache/<sha256>.json) — consulta
 *    repetida não queima requisição;
 *  - rate limiter serial com intervalo de 15 s entre chamas à rede;
 *  - runner por ARGV (spawn 'vt', args array) — nunca string interpolada, e a
 *    chave vai pelo ambiente (VTCLI_APIKEY), nunca como `--apikey` em argumentos
 *    (apareceria em logs/audit/ e no psQueue).
 *
 * Segurança de entrada: o hash é validado com regex antes de qualquer uso;
 * caminho de arquivo é dado LOCAL (só leitura via stream) e o conteúdo nunca
 * é ecoado — o cliente já conhece os caminhos que enviou.
 */
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, readFile, writeFile, readdir, stat } from "node:fs/promises";
import { join, dirname, basename, resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const SHA256_RE = /^[a-fA-F0-9]{64}$/;
const MAX_DUMP_CHARS = 2_000_000; // limite de saída do vt-cli, mesmo padrão do psQueue
const TIPO_QUOTA = Object.freeze({ perMinute: 4, perDay: 500 });
const TTL_PADRAO_MS = 24 * 60 * 60 * 1000;
const INTERVALO_PADRAO_MS = Math.ceil(60_000 / TIPO_QUOTA.perMinute); // 15 s

export const QUOTA = TIPO_QUOTA;

export function isValidHash(value) {
  return SHA256_RE.test(String(value ?? "").trim().toLowerCase());
}

function dirCachePadrao() {
  return process.env.MESTRE_VT_CACHE_DIR
    || join(__dirname, "..", "..", "v10", "data", "vt-cache");
}

function fileQuotaPadrao() {
  return process.env.MESTRE_VT_QUOTA_FILE
    || join(__dirname, "..", "..", "v10", "data", "vt-quota.json");
}

/** SHA-256 do arquivo lido em stream — local, sem tocar na rede. */
export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("error", (err) => {
      stream.close();
      reject(err);
    });
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex").toLowerCase()));
  });
}

/** Cache em disco: <dir>/<sha256>.json com { cachedAt, payload }. Nunca lança. */
export function createVtCache({ dir = dirCachePadrao(), ttlMs = TTL_PADRAO_MS } = {}) {
  const caminho = (hash) => join(dir, `${hash.toLowerCase()}.json`);

  async function get(hash) {
    let bruto;
    try {
      bruto = await readFile(caminho(hash), "utf8");
    } catch {
      return null; // ausente = miss sem erro
    }
    try {
      const parsed = JSON.parse(bruto);
      if (!parsed || typeof parsed.cachedAt !== "number" || !parsed.payload) return null;
      if (Date.now() - parsed.cachedAt > ttlMs) return null; // expirado = miss
      return parsed.payload;
    } catch {
      return null; // corrompido = miss (será sobrescrito no próximo set)
    }
  }

  async function set(hash, payload) {
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(caminho(hash), JSON.stringify({ cachedAt: Date.now(), payload }), "utf8");
      return true;
    } catch {
      return false; // cache é best-effort: falha de disco não derruba o tool
    }
  }

  return { dir, get, set };
}

/** Serializa chamadas de rede com intervalo mínimo entre elas (cota 4/min). */
export function createRateLimiter({ minIntervalMs = INTERVALO_PADRAO_MS } = {}) {  if (!Number.isFinite(minIntervalMs) || minIntervalMs < 0) {
    throw new Error("minIntervalMs deve ser um número >= 0.");
  }
  let ultimo = 0;
  let cadeia = Promise.resolve();

  function run(fn) {
    const execucao = cadeia.then(async () => {
      const agora = Date.now();
      const espera = ultimo === 0 ? 0 : Math.max(0, ultimo + minIntervalMs - agora);
      if (espera > 0) await new Promise((r) => setTimeout(r, espera));
      ultimo = Date.now();
      return fn();
    });
    // a cadeia continua mesmo se a chamada falhar
    cadeia = execucao.then(() => undefined, () => undefined);
    return execucao;
  }

  return { run, get minIntervalMs() { return minIntervalMs; } };
}

/* -------------------------------------------------------------------------- */
/* Cota diária (500/dia no plano gratuito)                                    */
/* -------------------------------------------------------------------------- */

/** Data UTC (a cota do VirusTotal reinicia à meia-noite UTC). */
function diaUtc(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * Ledger persistente de requisições do dia.
 *
 * Conta TODA tentativa de chamada à rede (conservador: um timeout pode ter
 * consumido cota, então não devolvemos a reserva). Reset automático quando a
 * data UTC muda — sem cron, sem estado em memória persistente.
 *
 * Arquivo: v10/data/vt-quota.json = { date: "YYYY-MM-DD", count: N, updatedAt }
 * Nunca lança: falha de disco apenas desativa o controle (best-effort).
 */
export function createQuotaLedger({ file = fileQuotaPadrao(), perDay = TIPO_QUOTA.perDay } = {}) {
  async function ler() {
    try {
      const parsed = JSON.parse(await readFile(file, "utf8"));
      const hoje = diaUtc();
      if (parsed?.date === hoje && Number.isFinite(Number(parsed.count))) {
        return { date: hoje, count: Math.max(0, Number(parsed.count)) };
      }
    } catch {
      /* ausente ou corrompido: recomeça o dia */
    }
    return { date: diaUtc(), count: 0 };
  }

  async function gravar(atual) {
    try {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify({ ...atual, updatedAt: new Date().toISOString() }), "utf8");
      return true;
    } catch {
      return false; // best-effort
    }
  }

  /** Reserva n requisições. allowed=false quando a cota do dia acabou. */
  async function reserve(n = 1) {
    const base = await ler();
    const usados = base.count + Math.max(0, Math.trunc(n));
    if (usados > perDay) {
      return { allowed: false, date: base.date, used: base.count, remaining: Math.max(0, perDay - base.count), perDay };
    }
    const novo = { date: base.date, count: usados };
    await gravar(novo);
    return { allowed: true, date: novo.date, used: novo.count, remaining: Math.max(0, perDay - novo.count), perDay };
  }

  async function status() {
    const base = await ler();
    return { date: base.date, used: base.count, remaining: Math.max(0, perDay - base.count), perDay, file };
  }

  return { file, reserve, status, perDay };
}

/** Runner padrão: executa o binário `vt` com ARGV array e captura a saída. */
export function runVtCli(args, { timeoutMs = 30_000 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = "";
    let stderr = "";
    let finalizado = false;

    let child;
    try {
      child = spawn("vt", args.map(String), { shell: false, windowsHide: true });
    } catch (err) {
      return resolve({ ok: false, error: err.message, stdout: "", stderr: "", durationMs: 0 });
    }
    child.on("error", (err) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      const dica = err?.code === "ENOENT"
        ? "vt-cli não encontrado — rode pwsh -File scripts/install-prereqs.ps1 -Pacote vt-cli"
        : "";
      resolve({ ok: false, error: dica ? `${err.message}. ${dica}` : err.message, stdout, stderr, durationMs: Date.now() - started });
    });

    const encerrar = (extra = {}) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      resolve({ ok: !extra.erro, exitCode: child.exitCode, stdout, stderr, durationMs: Date.now() - started, ...extra });
    };

    const timer = setTimeout(() => {
      try { child.kill("SIGKILL"); } catch { /* já saiu */ }
      encerrar({ erro: true, timedOut: true, error: `timeout: excedeu ${timeoutMs} ms` });
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();

    child.stdout?.on("data", (chunk) => { if (stdout.length < MAX_DUMP_CHARS) stdout += chunk.toString("utf8"); });
    child.stderr?.on("data", (chunk) => { if (stderr.length < 64 * 1024) stderr += chunk.toString("utf8"); });
    child.on("close", (code) => {
      if (finalizado) return;
      encerrar({ erro: code !== 0, exitCode: code });
    });
  });
}

/** Extrai o JSON da última linha iniciando por "{" (vt-cli pode emitir avisos antes). */
function parseJsonVt(texto) {
  const bruto = String(texto || "").trim();
  if (!bruto) return { data: null, parseError: "saida vazia" };
  try {
    return { data: JSON.parse(bruto), parseError: "" };
  } catch {
    const ultima = bruto.split(/\r?\n/).filter((l) => l.trim().startsWith("{")).pop();
    if (ultima) {
      try { return { data: JSON.parse(ultima), parseError: "" }; } catch { /* cai abaixo */ }
    }
    return { data: null, parseError: "saida nao e JSON valido" };
  }
}

const STAT_KEYS = ["malicious", "suspicious", "undetected", "harmless", "timeout"];

/** Deriva o veredito a partir de last_analysis_stats. Puro, para testes. */
export function computeVerdict(stats) {
  const s = stats && typeof stats === "object" ? stats : {};
  const base = {};
  let algumNumero = false;
  for (const k of STAT_KEYS) {
    const n = Number(s[k]);
    if (Number.isFinite(n)) { base[k] = n; algumNumero = true; }
  }
  if (!algumNumero) return { stats: null, verdict: "unknown", totals: { malicious: 0, suspicious: 0 } };
  const malicious = base.malicious ?? 0;
  const suspicious = base.suspicious ?? 0;
  const verdict = malicious > 0 ? "malicious" : suspicious > 0 ? "suspicious" : "clean";
  const undetected = base.undetected ?? 0;
  const harmless = base.harmless ?? 0;
  const engines = malicious + suspicious + undetected + harmless + (base.timeout ?? 0);
  return { stats: base, verdict, engines, label: null };
}

function motivoFalhaVt(stderr, error, timedOut, exitCode) {
  const texto = `${error || ""} ${stderr || ""}`.toLowerCase();
  if (timedOut) return "timeout: vt-cli excedeu o tempo";
  if (/401|unauthor|forbidden|403/.test(texto)) return "API key ausente ou invalida: configure VTCLI_APIKEY em .env.local (ou rode 'vt init')";
  if (/quota|429/.test(texto)) return `quota do VirusTotal esgotada (${QUOTA.perMinute}/min, ${QUOTA.perDay}/dia no plano gratuito)`;
  return error || (exitCode != null ? `exitCode ${exitCode}` : "motivo desconhecido");
}

/**
 * Consulta UM hash já validado: cache → rate limiter → vt-cli → verdict.
 * `runner(args)` receb o argv completo; `limiter.run` serializa a rede.
 */
export async function lookupFileHash(hash, { cache, limiter, runner, quota, ttlRefresh = true } = {}) {
  const hashLimpo = String(hash).toLowerCase();
  if (!SHA256_RE.test(hashLimpo)) {
    return { ok: false, hash: hashLimpo, verdict: "unknown", reason: "hash invalido (esperado SHA-256 hexadecimal de 64 caracteres)" };
  }
  if (cache) {
    const doCache = await cache.get(hashLimpo);
    if (doCache) return { ok: true, hash: hashLimpo, cached: true, ...doCache };
  }
  // Cota diária: reserva ANTES de tocar na rede. Sem reserva, não há chamada.
  let cotaInfo = null;
  if (quota) {
    cotaInfo = await quota.reserve(1);
    if (!cotaInfo.allowed) {
      return {
        ok: false,
        hash: hashLimpo,
        cached: false,
        verdict: "unknown",
        quotaExceeded: true,
        reason: `quota diaria do VirusTotal esgotada (${cotaInfo.used}/${cotaInfo.perDay} hoje, reseta 00:00 UTC)`,
        quota: cotaInfo,
      };
    }
  }
  const saida = limiter
    ? await limiter.run(() => runner(["file", hashLimpo, "--format", "json"]))
    : await runner(["file", hashLimpo, "--format", "json"]);
  if (!saida.ok) {
    return { ok: false, hash: hashLimpo, cached: false, verdict: "unknown", reason: motivoFalhaVt(saida.stderr, saida.error, saida.timedOut, saida.exitCode), stderr: String(saida.stderr || "").slice(0, 400) };
  }
  const { data, parseError } = parseJsonVt(saida.stdout);
  if (!data) {
    return { ok: false, hash: hashLimpo, cached: false, verdict: "unknown", reason: `saida invalida: ${parseError}` };
  }
  const attrs = data?.data?.attributes ?? data?.attributes ?? {};
  const statsBrutos = attrs.last_analysis_stats ?? {};
  const { stats, verdict, engines } = computeVerdict(statsBrutos);
  if (!stats) {
    return { ok: false, hash: hashLimpo, cached: false, verdict: "unknown", reason: "resposta sem last_analysis_stats (arquivo pode ser desconhecido do VirusTotal)" };
  }
  const payload = {
    verdict,
    stats,
    engines,
    label: attrs.popular_threat_classification?.suggested_threat_label ?? null,
    meaningfulName: attrs.meaningful_name ?? null,
    typeTags: Array.isArray(attrs.type_tags) ? attrs.type_tags.slice(0, 8) : [],
  };
  if (cache && ttlRefresh) await cache.set(hashLimpo, payload);
  return { ok: true, hash: hashLimpo, cached: false, ...payload };
}

/**
 * Checkup em lote: até 20 caminhos locais → SHA-256 local → consulta por hash.
 * Nunca transmite o arquivo. Relatório no padrão do projeto (summary + failures[]).
 */
export async function vtHashCheckup(input = {}, { cache = createVtCache(), limiter = createRateLimiter(), runner = runVtCli, quota = createQuotaLedger(), maxPaths = 20 } = {}) {
  const inicio = Date.now();
  const origem = Array.isArray(input.paths) ? input.paths : [];
  const excedentes = Math.max(0, origem.length - maxPaths);
  const caminhos = origem.slice(0, maxPaths);

  const relatorios = [];
  const failures = [];
  let succeeded = 0;
  let cachedCount = 0;
  let networkCalls = 0;

  for (let i = 0; i < caminhos.length; i += 1) {
    const path = String(caminhos[i] ?? "").trim();
    const item = { index: i, path, ok: false };

    if (!path) {
      item.reason = "caminho vazio";
      failures.push({ path, reason: item.reason });
      relatorios.push(item);
      continue;
    }
    let hash;
    try {
      hash = await sha256File(path);
    } catch (err) {
      const motivo = err?.code === "ENOENT" ? "arquivo inexistente" : `falha ao ler: ${err?.code || err?.message}`;
      item.reason = motivo;
      failures.push({ path, reason: motivo });
      relatorios.push(item);
      continue;
    }
    item.sha256 = hash;

    // Consulta (com cache); a rede é limitada por 4/min pelo limiter.
    const antes = Date.now();
    const consulta = await lookupFileHash(hash, {
      cache,
      limiter: {
        run: (fn) => {
          networkCalls += 1;
          return limiter.run(fn);
        },
      },
      runner,
      quota,
    });
    const esperaMs = Date.now() - antes;

    if (!consulta.ok) {
      item.reason = consulta.reason;
      item.verdict = "unknown";
      failures.push({ path, reason: consulta.reason });
      relatorios.push(item);
      continue;
    }
    if (consulta.cached) cachedCount += 1;
    succeeded += 1;
    relatorios.push({
      ...item,
      ok: true,
      cached: !!consulta.cached,
      verdict: consulta.verdict,
      stats: consulta.stats,
      engines: consulta.engines ?? null,
      label: consulta.label ?? null,
      esperaNavegLimitedMs: consulta.cached ? 0 : esperaMs,
    });
  }

  const failed = caminhos.length - succeeded;
  const cotaDia = quota ? await quota.status() : null;
  const apiKeyConfigured = Boolean(process.env.VTCLI_APIKEY);
  const warnings = [];
  if (excedentes > 0) warnings.push(`${excedentes} path(s) ignorado(s): limite de ${maxPaths} por chamada`);
  if (caminhos.length > 0 && !apiKeyConfigured) warnings.push("VTCLI_APIKEY vazia em .env.local — o vt-cli só funciona se houver chave em 'vt init' ou .env.local");
  if (caminhos.length === 0) warnings.push("nenhum path informado");

  return {
    ok: succeeded > 0,
    command: "vt.hash.checkup",
    timestampUtc: new Date().toISOString(),
    totalWallTimeMs: Date.now() - inicio,
    quota: { ...QUOTA },
    cacheDir: cache.dir,
    summary: {
      requested: caminhos.length,
      succeeded,
      failed,
      cached: cachedCount,
      networkCalls,
      partialFailure: succeeded > 0 && failed > 0,
      apiKeyConfigured,
      ...(cotaDia ? { quotaToday: { used: cotaDia.used, remaining: cotaDia.remaining, perDay: cotaDia.perDay, date: cotaDia.date } } : {}),
      ...(failures.length ? { failures } : {}),
      ...(warnings.length ? { warnings } : {}),
    },
    results: relatorios,
  };
}

/** Health-check: binário presente, versão, chave configurada e cota. */
export async function vtHealth({ runner = runVtCli, quota = createQuotaLedger() } = {}) {
  const apiKeyConfigured = Boolean(process.env.VTCLI_APIKEY);
  let vtFound = false;
  let version = null;
  const saida = await runner(["version"], { timeoutMs: 10_000 });
  if (saida.ok) {
    vtFound = true;
    version = String(saida.stdout || "").trim().split(/\r?\n/)[0] || null;
  }
  const cotaDia = quota ? await quota.status() : null;
  return {
    ok: vtFound,
    command: "vt.health",
    vtFound,
    version,
    apiKeyConfigured,
    quota: { ...QUOTA },
    ...(cotaDia ? { quotaToday: { used: cotaDia.used, remaining: cotaDia.remaining, perDay: cotaDia.perDay, date: cotaDia.date } } : {}),
    cacheDir: dirCachePadrao(),
    ...(saida.ok ? {} : { reason: motivoFalhaVt(saida.stderr, saida.error, saida.timedOut, saida.exitCode) }),
  };
}

/**
 * vt_cache_status — inspeciona o cache local (v10/data/vt-cache/) sem tocar na
 * rede: entradas válidas/expiradas/corrompidas e quantas requisições o cache
 * economizou (cada hit = 1 req a menos na cota de 500/dia).
 */
export async function vtCacheStatus({ dir = dirCachePadrao(), ttlMs = TTL_PADRAO_MS, quota = createQuotaLedger() } = {}) {
  const inicio = Date.now();
  let arquivos;
  try {
    arquivos = await readdir(dir);
  } catch {
    return {
      ok: true,
      command: "vt.cache.status",
      cacheDir: dir,
      exists: false,
      counts: { valid: 0, expired: 0, corrupt: 0, total: 0 },
      requestsSaved: 0,
      quota: { ...QUOTA },
      totalWallTimeMs: Date.now() - inicio,
    };
  }
  let valid = 0;
  let expired = 0;
  let corrupt = 0;
  const agora = Date.now();
  for (const nome of arquivos) {
    if (!/^[a-f0-9]{64}\.json$/.test(nome)) continue;
    try {
      const parsed = JSON.parse(await readFile(join(dir, nome), "utf8"));
      if (!parsed || typeof parsed.cachedAt !== "number" || !parsed.payload) { corrupt += 1; continue; }
      if (agora - parsed.cachedAt > ttlMs) expired += 1;
      else valid += 1;
    } catch {
      corrupt += 1;
    }
  }
  const total = valid + expired + corrupt;
  return {
    ok: true,
    command: "vt.cache.status",
    cacheDir: dir,
    exists: true,
    counts: { valid, expired, corrupt, total },
    // cada entrada válida no cache = 1 req que não precisa ir à VT nas próximas 24h
    requestsSaved: valid,
    quota: { ...QUOTA },
    ...(quota ? { quotaToday: await quota.status() } : {}),
    ttlHours: Math.round(ttlMs / 3600000),
    totalWallTimeMs: Date.now() - inicio,
  };
}

/**
 * Camada 2 (gated): upload de arquivo ao VirusTotal.
 *
 * Fluxo seguro por padrão:
 *  - dryRun=true: só preview (nome, tamanho, sha256), sem upload.
 *  - para subir de fato: dryRun=false + dois confirms explícitos.
 */
// Nomes e pastas que nunca sobem ao VirusTotal: o upload é público e irreversível,
// e o caminho vem do agente (pode ter sido induzido por prompt injection).
const UPLOAD_DIRS_BLOQUEADAS = new Set([
  ".ssh", ".gnupg", ".aws", ".azure", ".kube", ".docker", ".git", ".mcp-auth", ".obsidian",
  ".keys", "cofre", "cofre remoto", "chaves", "credentials", "secrets",
]);
const UPLOAD_ARQUIVO_BLOQUEADO = /^(\.env(\..*)?|\.npmrc|\.pypirc|\.netrc|id_(rsa|ed25519|ecdsa|dsa)(\.pub)?|known_hosts|credentials(\.json)?|secrets?(\..*)?|extension-token\.json|.*\.(pem|key|pfx|p12|kdbx|ppk|jks|keystore|sqlite|db))$/i;

/** Retorna o motivo da recusa, ou null quando o caminho pode ser considerado para upload. */
export function motivoUploadBloqueado(absolutePath) {
  const partes = String(absolutePath).split(/[\\/]/).filter(Boolean);
  const nome = partes[partes.length - 1] || "";
  if (UPLOAD_ARQUIVO_BLOQUEADO.test(nome)) return `arquivo sensível não pode ser enviado ao VirusTotal (${nome})`;
  const dir = partes.slice(0, -1).find((parte) => UPLOAD_DIRS_BLOQUEADAS.has(parte.toLowerCase()));
  if (dir) return `pasta protegida não pode ser enviada ao VirusTotal (${dir})`;
  return null;
}

/**
 * `approve(preview)` é a aprovação humana (interface do launcher). Sem ela o
 * upload real é recusado: confirmPublicUpload/acknowledge são parâmetros que o
 * próprio agente preenche, então não provam que uma pessoa concordou.
 */
export async function vtScanUpload(input = {}, { runner = runVtCli, approve = null } = {}) {
  const filePath = typeof input.path === "string" ? input.path.trim() : "";
  if (!filePath) {
    return { ok: false, command: "vt.scan.upload", error: "path é obrigatório" };
  }

  const absolutePath = resolve(filePath);
  const bloqueio = motivoUploadBloqueado(absolutePath);
  if (bloqueio) {
    return { ok: false, command: "vt.scan.upload", uploaded: false, error: bloqueio };
  }
  let file;
  try {
    file = await stat(absolutePath);
  } catch {
    return { ok: false, command: "vt.scan.upload", error: "arquivo não encontrado" };
  }
  if (!file.isFile()) {
    return { ok: false, command: "vt.scan.upload", error: "path não aponta para arquivo regular" };
  }

  const digest = await sha256File(absolutePath);
  const preview = {
    path: absolutePath,
    name: basename(absolutePath),
    sizeBytes: file.size,
    sha256: digest,
    warning: "upload ao VirusTotal é público e irreversível",
  };

  const dryRun = input.dryRun !== false;
  if (dryRun) {
    return {
      ok: true,
      command: "vt.scan.upload",
      dryRun: true,
      uploaded: false,
      preview,
      nextStep: "reenvie com dryRun=false + confirmPublicUpload=true + acknowledge='I_UNDERSTAND_PUBLIC_UPLOAD'",
    };
  }

  if (input.confirmPublicUpload !== true || input.acknowledge !== "I_UNDERSTAND_PUBLIC_UPLOAD") {
    return {
      ok: false,
      command: "vt.scan.upload",
      uploaded: false,
      preview,
      error: "confirmação insuficiente para upload público irreversível",
    };
  }

  if (typeof approve !== "function") {
    return { ok: false, command: "vt.scan.upload", uploaded: false, preview, error: "upload exige aprovação humana na interface do Mestre do PC" };
  }
  const aprovacao = await approve(preview);
  if (!aprovacao?.ok) {
    return {
      ok: false,
      command: "vt.scan.upload",
      uploaded: false,
      preview,
      approvalId: aprovacao?.approvalId || undefined,
      error: aprovacao?.mensagem || "aprovação humana não concedida",
    };
  }

  const wait = input.wait !== false;
  const args = ["scan", "file", absolutePath, ...(wait ? ["--wait"] : [])];
  const saida = await runner(args, { timeoutMs: 120_000 });
  if (!saida.ok) {
    return {
      ok: false,
      command: "vt.scan.upload",
      uploaded: false,
      preview,
      error: motivoFalhaVt(saida.stderr, saida.error, saida.timedOut, saida.exitCode),
      stderr: String(saida.stderr || "").slice(0, 400),
    };
  }

  const parsed = parseJsonVt(saida.stdout);
  return {
    ok: true,
    command: "vt.scan.upload",
    dryRun: false,
    uploaded: true,
    preview,
    result: parsed.data || String(saida.stdout || "").trim().slice(0, 1200),
  };
}

/* -------------------------------------------------------------------------- */
/* Evidência em Markdown para o Obsidian                                      */
/* -------------------------------------------------------------------------- */

const PROTECTED_VAULT_DIRS = new Set(["cofre", "cofre remoto", ".ssh", ".mcp-auth", ".obsidian"]);

function safeIso(value) {
  const d = value ? new Date(value) : new Date();
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
}

/** Escapa caracteres que quebrariam tabela/código no Markdown. */
function mdCell(value) {
  return String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .replace(/`/g, "'")
    .slice(0, 400);
}

function resolveVaultPath(vaultPath) {
  const home = resolve(process.env.USERPROFILE || process.env.HOME || "");
  const vault = resolve(vaultPath || process.env.OBSIDIAN_VAULT_PATH || join(home, "Projetos"));
  const rel = relative(home, vault);
  if (!home || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error("o vault deve estar dentro da pasta do usuário");
  }
  if (vault.split(/[\\/]/).some((part) => PROTECTED_VAULT_DIRS.has(part.toLowerCase()))) {
    throw new Error("o vault aponta para uma pasta protegida");
  }
  return vault;
}

/**
 * Converte um relatório do vt_hash_checkup (ou uma lista de resultados com a
 * mesma forma) em uma nota Markdown de evidência, pronta para o sync_obsidian.
 *
 * Puro: não escreve nada em disco. A escrita é feita por writeVtEvidenceNote.
 */
export function buildVtEvidenceMarkdown(report = {}, { title = null } = {}) {
  const results = Array.isArray(report) ? report : (Array.isArray(report.results) ? report.results : []);
  const summary = (!Array.isArray(report) && report.summary) ? report.summary : {};
  const generatedAt = safeIso(report.timestampUtc);
  const verdicts = results.reduce((acc, r) => {
    const v = r.ok ? (r.verdict || "unknown") : "erro";
    acc[v] = (acc[v] || 0) + 1;
    return acc;
  }, {});
  const contagem = Object.entries(verdicts).map(([k, v]) => `${k}: ${v}`).join(" · ") || "sem resultados";

  const linhas = [];
  linhas.push("---");
  linhas.push("tipo: evidencia-threat-intel");
  linhas.push("fonte: VirusTotal (hash-first)");
  linhas.push(`gerado_em: ${generatedAt}`);
  if (summary.requested != null) linhas.push(`arquivos_verificados: ${summary.requested}`);
  linhas.push("---");
  linhas.push("");
  linhas.push(`# ${title || `Evidência VirusTotal — ${generatedAt.slice(0, 10)}`}`);
  linhas.push("");
  linhas.push("> Evidência gerada automaticamente pelo Mestre do PC. O arquivo **nunca** foi enviado:");
  linhas.push("> apenas o SHA-256 foi consultado no VirusTotal.");
  linhas.push("");
  linhas.push(`Resumo: **${contagem}**`);
  if (summary.cached != null || summary.networkCalls != null) {
    linhas.push(`Cache: ${summary.cached ?? 0} hit(s) · rede: ${summary.networkCalls ?? 0} requisição(ões)`);
  }
  linhas.push("");
  linhas.push("## Resultados");
  linhas.push("");
  linhas.push("| Arquivo | SHA-256 | Veredito | Maliciosos | Suspeitos | Motores |");
  linhas.push("| :--- | :--- | :--- | ---: | ---: | ---: |");
  for (const r of results) {
    const nome = basename(String(r.path || "?"));
    const hash = r.sha256 ? `\`${String(r.sha256).slice(0, 16)}…\`` : "—";
    const veredito = r.ok ? (r.verdict || "unknown") : `erro: ${mdCell(r.reason || "falha")}`;
    const m = r.stats?.malicious ?? "—";
    const s = r.stats?.suspicious ?? "—";
    const e = r.engines ?? "—";
    linhas.push(`| ${mdCell(nome)} | ${hash} | ${mdCell(veredito)} | ${m} | ${s} | ${e} |`);
  }
  const falhas = summary.failures || [];
  if (falhas.length) {
    linhas.push("");
    linhas.push("## Falhas");
    linhas.push("");
    for (const f of falhas) {
      linhas.push(`- \`${mdCell(f.path || "?")}\`: ${mdCell(f.reason || "motivo desconhecido")}`);
    }
  }
  linhas.push("");
  linhas.push(`_Gerado em ${generatedAt} · cota gratuita: ${QUOTA.perMinute}/min, ${QUOTA.perDay}/dia._`);
  linhas.push("");
  return linhas.join("\n");
}

/**
 * Grava a nota de evidência no vault (subpasta padrão `Mestre/Evidencias-VT`).
 * Só escreve dentro do vault; nome de arquivo é gerado (sem entrada do usuário).
 */
export async function writeVtEvidenceNote(report = {}, {
  vaultPath = process.env.OBSIDIAN_VAULT_PATH,
  subdir = "Mestre/Evidencias-VT",
  fileName = null,
} = {}) {
  const vault = resolveVaultPath(vaultPath);
  const destino = join(vault, ...subdir.split("/"));
  process.stdout.write(""); // no-op: mantém a função sem efeitos colaterais de log
  try {
    await mkdir(destino, { recursive: true });
  } catch (e) {
    if (e?.code !== "EEXIST") throw new Error(`não foi possível criar a pasta de evidências: ${e?.message || e}`);
  }
  const ts = safeIso(report.timestampUtc).replace(/[:.]/g, "-");
  const nome = fileName
    ? `${String(fileName).replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80)}.md`
    : `evidencia-vt-${ts}.md`;
  const abs = join(destino, nome);
  const conteudo = buildVtEvidenceMarkdown(report);
  await writeFile(abs, conteudo, "utf8");
  return {
    ok: true,
    command: "vt.evidence.write",
    vaultPath: vault,
    relativePath: relative(vault, abs).replaceAll("\\", "/"),
    bytes: Buffer.byteLength(conteudo, "utf8"),
    nextStep: "rode sync_obsidian para indexar a evidência e depois search_obsidian para consultá-la",
  };
}
