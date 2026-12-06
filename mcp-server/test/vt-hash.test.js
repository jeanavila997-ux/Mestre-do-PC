import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  QUOTA,
  isValidHash,
  sha256File,
  createVtCache,
  createRateLimiter,
  computeVerdict,
  lookupFileHash,
  vtHashCheckup,
  vtHealth,
  buildVtEvidenceMarkdown,
  createQuotaLedger,
} from "../tools/vt-hash.js";

const HASH_A = "0".repeat(64);
const HASH_B = "b".repeat(64);

/* ---------- validação de hash ---------- */

test("isValidHash aceita SHA-256 hexadecimal e rejeita injeção", () => {
  assert.equal(isValidHash(HASH_A), true);
  assert.equal(isValidHash(HASH_A.toUpperCase()), true);
  for (const ruim of ["", "abc", "$(calc)", "0".repeat(63), "0".repeat(65), "z".repeat(64), "0".repeat(64) + "; rm", null, 42]) {
    assert.equal(isValidHash(ruim), false, `deveria rejeitar: ${JSON.stringify(ruim)}`);
  }
});

/* ---------- sha256 local ---------- */

test("sha256File calcula SHA-256 local de arquivo temporário", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "vt-"));
  const p = join(dir, "amostra.txt");
  await writeFile(p, "conteudo de teste");
  const hash = await sha256File(p);
  assert.equal(hash.length, 64);
  assert.match(hash, /^[a-f0-9]{64}$/);
  // determinístico
  assert.equal(hash, await sha256File(p));
  await assert.rejects(() => sha256File(join(dir, "nao-existe")));
});

/* ---------- cache em disco ---------- */

test("createVtCache: miss ausente, hit após set, miss após TTL e corrupção", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "vt-cache-"));
  const cache = createVtCache({ dir, ttlMs: 1000 });
  assert.equal(await cache.get(HASH_A), null, "ausente = miss sem erro");

  const payload = { verdict: "clean", stats: { malicious: 0 } };
  await cache.set(HASH_A, payload);
  assert.deepEqual(await cache.get(HASH_A), payload, "hit dentro do TTL");

  // corrupção: escreve lixo no arquivo
  await writeFile(join(dir, `${HASH_A}.json`), "{nao-json");
  assert.equal(await cache.get(HASH_A), null, "corrompido = miss");

  // expiração
  await cache.set(HASH_B, { verdict: "malicious" });
  const cacheExpirado = createVtCache({ dir, ttlMs: -1 });
  assert.equal(await cacheExpirado.get(HASH_B), null, "expirado = miss");
});

/* ---------- rate limiter ---------- */

test("createRateLimiter serializa e respeita intervalo mínimo", async () => {
  const limiter = createRateLimiter({ minIntervalMs: 30 });
  const tempos = [];
  const marca = () => { tempos.push(Date.now()); };
  await Promise.all([limiter.run(marca), limiter.run(marca), limiter.run(marca)]);
  assert.equal(tempos.length, 3);
  // intervalo entre execuções >= 30ms
  for (let i = 1; i < tempos.length; i += 1) {
    assert.ok(tempos[i] - tempos[i - 1] >= 25, `intervalo ${i}: ${tempos[i] - tempos[i - 1]}`);
  }
});

test("createRateLimiter continua após falha", async () => {
  const limiter = createRateLimiter({ minIntervalMs: 0 });
  await assert.rejects(() => limiter.run(() => { throw new Error("x"); }));
  const r = await limiter.run(() => 42);
  assert.equal(r, 42);
  assert.throws(() => createRateLimiter({ minIntervalMs: -1 }));
});

/* ---------- computeVerdict ---------- */

test("computeVerdict: malicious > suspicious > clean, e stats ausente", () => {
  assert.equal(computeVerdict({ malicious: 2, suspicious: 0, undetected: 60 }).verdict, "malicious");
  assert.equal(computeVerdict({ malicious: 0, suspicious: 1, undetected: 60 }).verdict, "suspicious");
  assert.equal(computeVerdict({ malicious: 0, suspicious: 0, undetected: 60 }).verdict, "clean");
  assert.equal(computeVerdict(null).verdict, "unknown");
  assert.equal(computeVerdict({}).verdict, "unknown");
  const comLabel = computeVerdict({ malicious: 1, harmless: 70, undetected: 5 });
  assert.equal(comLabel.engines, 76);
});

/* ---------- lookupFileHash (mock runner, sem rede) ---------- */

function mockRunner(statsOverride) {
  return async () => ({
    ok: true, exitCode: 0,
    stdout: JSON.stringify({ data: { attributes: { last_analysis_stats: statsOverride ?? { malicious: 0, suspicious: 0, undetected: 60, harmless: 12 } } } }),
    stderr: "",
  });
}

test("lookupFileHash: consulta e cacheia o veredito", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vt-"));
  const cache = createVtCache({ dir });
  let chamadas = 0;
  const runner = async (args) => { chamadas += 1; return mockRunner()(args); };

  const r1 = await lookupFileHash(HASH_A, { cache, runner });
  assert.equal(r1.ok, true);
  assert.equal(r1.cached, false);
  assert.equal(r1.verdict, "clean");
  assert.equal(chamadas, 1);

  const r2 = await lookupFileHash(HASH_A, { cache, runner });
  assert.equal(r2.cached, true, "segunda consulta vem do cache");
  assert.equal(chamadas, 1, "cache não chama a rede");
});

test("lookupFileHash: hash inválido não chama runner", async () => {
  let chamou = false;
  const r = await lookupFileHash("$(calc)", { runner: () => { chamou = true; } });
  assert.equal(r.ok, false);
  assert.match(r.reason, /hash invalido/);
  assert.equal(chamou, false);
});

test("lookupFileHash: 401 vira mensagem de API key", async () => {
  const r = await lookupFileHash(HASH_A, {
    runner: async () => ({ ok: false, exitCode: 1, error: "", stderr: "401 Unauthorized", stdout: "" }),
  });
  assert.equal(r.ok, false);
  assert.match(r.reason, /VTCLI_APIKEY/);
});

/* ---------- vtHashCheckup (mock, sem rede) ---------- */

/** Ledger de cota isolado (não toca v10/data/vt-quota.json). */
async function ledgerTemp(perDay = 500) {
  const dir = await mkdtemp(join(tmpdir(), "vt-quota-"));
  return createQuotaLedger({ file: join(dir, "quota.json"), perDay });
}

test("vtHashCheckup: lote com arquivo válido e inexistente, summary.failures", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vt-checkup-"));
  const ok = join(dir, "ok.txt");
  await writeFile(ok, "conteudo");
  const cache = createVtCache({ dir: join(dir, "cache") });
  const limiter = createRateLimiter({ minIntervalMs: 0 });

  const r = await vtHashCheckup(
    { paths: [ok, join(dir, "inexistente.exe"), ok] },
    { cache, limiter, runner: mockRunner(), quota: await ledgerTemp() },
  );
  assert.equal(r.command, "vt.hash.checkup");
  assert.equal(r.summary.requested, 3);
  assert.equal(r.summary.succeeded, 2, "ok + duplicado (segundo vem do cache)");
  assert.equal(r.summary.failed, 1);
  assert.equal(r.summary.cached, 1, "duplicado consulta o cache");
  assert.equal(r.summary.networkCalls, 1, "só o primeiro foi à rede");
  assert.ok(Array.isArray(r.summary.failures));
  assert.match(r.summary.failures[0].reason, /inexistente/);
  assert.equal(r.results[0].ok, true);
  assert.equal(r.results[0].verdict, "clean");
  assert.match(r.results[0].sha256, /^[a-f0-9]{64}$/);
});

test("vtHashCheckup: limita a 20 paths e avisa", async () => {
  const cache = createVtCache({ dir: join(tmpdir(), `vt-${Date.now()}`) });
  const r = await vtHashCheckup(
    { paths: Array(25).fill("C:/x/y.exe") },
    { cache, limiter: createRateLimiter({ minIntervalMs: 0 }), runner: mockRunner(), quota: await ledgerTemp() },
  );
  assert.equal(r.summary.requested, 20);
  assert.ok(r.summary.warnings.some((w) => /limite de 20/.test(w)));
});

/* ---------- vtHealth ---------- */

test("vtHealth: binário ausente dá dica de instalação", async () => {
  const r = await vtHealth({ runner: async () => ({ ok: false, error: "spawn vt ENOENT", stdout: "", stderr: "" }) });
  assert.equal(r.ok, false);
  assert.equal(r.vtFound, false);
  assert.equal(typeof r.apiKeyConfigured, "boolean");
  assert.deepEqual(r.quota, QUOTA);
});

test("vtHealth: binário presente devolve versão", async () => {
  const r = await vtHealth({ runner: async () => ({ ok: true, stdout: "vt-cli version 1.3.1\n", stderr: "" }) });
  assert.equal(r.ok, true);
  assert.equal(r.vtFound, true);
  assert.match(r.version, /1\.3\.1/);
});

/* ---------- vtCacheStatus ---------- */

test("vtCacheStatus: conta validas/expiradas/corrompidas e requestsSaved", async () => {
  const { vtCacheStatus } = await import("../tools/vt-hash.js");
  const dir = await mkdtemp(join(tmpdir(), "vt-status-"));
  // 1 valida, 1 expirada, 1 corrompida, 1 arquivo que nao e cache (ignorado)
  await writeFile(join(dir, `${HASH_A}.json`), JSON.stringify({ cachedAt: Date.now(), payload: { verdict: "clean" } }));
  await writeFile(join(dir, `${HASH_B}.json`), JSON.stringify({ cachedAt: Date.now() - 25 * 3600000, payload: { verdict: "clean" } }));
  await writeFile(join(dir, `${"c".repeat(64)}.json`), "{lixo");
  await writeFile(join(dir, "notas.txt"), "ignorar");

  const r = await vtCacheStatus({ dir, ttlMs: 24 * 3600000 });
  assert.equal(r.ok, true);
  assert.equal(r.exists, true);
  assert.equal(r.counts.valid, 1);
  assert.equal(r.counts.expired, 1);
  assert.equal(r.counts.corrupt, 1);
  assert.equal(r.counts.total, 3);
  assert.equal(r.requestsSaved, 1, "so entradas validas economizam cota");
});

test("vtCacheStatus: cache inexistente nao lanca", async () => {
  const { vtCacheStatus } = await import("../tools/vt-hash.js");
  const r = await vtCacheStatus({ dir: join(tmpdir(), `nao-existe-${Date.now()}`) });
  assert.equal(r.ok, true);
  assert.equal(r.exists, false);
  assert.equal(r.counts.total, 0);
});

/* ---------- vtScanUpload (camada 2 gated) ---------- */

test("vtScanUpload: dry-run por padrão só retorna preview (sem upload)", async () => {
  const { vtScanUpload } = await import("../tools/vt-hash.js");
  const dir = await mkdtemp(join(tmpdir(), "vt-upload-"));
  const p = join(dir, "sample.bin");
  await writeFile(p, "abc");
  let called = false;
  const r = await vtScanUpload({ path: p }, { runner: async () => { called = true; return { ok: true, stdout: "{}" }; } });
  assert.equal(r.ok, true);
  assert.equal(r.dryRun, true);
  assert.equal(r.uploaded, false);
  assert.equal(called, false, "dryRun nao chama a rede");
  assert.match(r.preview.sha256, /^[a-f0-9]{64}$/);
});

test("vtScanUpload: sem dupla confirmação bloqueia upload", async () => {
  const { vtScanUpload } = await import("../tools/vt-hash.js");
  const dir = await mkdtemp(join(tmpdir(), "vt-upload-"));
  const p = join(dir, "sample.bin");
  await writeFile(p, "abc");
  const r = await vtScanUpload({ path: p, dryRun: false, confirmPublicUpload: true, acknowledge: "ERRADO" }, { runner: async () => ({ ok: true, stdout: "{}" }) });
  assert.equal(r.ok, false);
  assert.equal(r.uploaded, false);
  assert.match(r.error, /confirmação insuficiente/);
});

test("vtScanUpload: upload real chama runner quando dupla confirmação está ok", async () => {
  const { vtScanUpload } = await import("../tools/vt-hash.js");
  const dir = await mkdtemp(join(tmpdir(), "vt-upload-"));
  const p = join(dir, "sample.bin");
  await writeFile(p, "abc");
  let argsRecebidos = null;
  const r = await vtScanUpload(
    { path: p, dryRun: false, confirmPublicUpload: true, acknowledge: "I_UNDERSTAND_PUBLIC_UPLOAD", wait: false },
    {
      runner: async (args) => { argsRecebidos = args; return { ok: true, stdout: "{\"id\":\"analysis-1\"}" }; },
      approve: async () => ({ ok: true, approvalId: "ap-1" }),
    },
  );
  assert.equal(r.ok, true);
  assert.equal(r.uploaded, true);
  assert.deepEqual(argsRecebidos.slice(0, 3), ["scan", "file", p]);
});

const CONFIRMACAO = { dryRun: false, confirmPublicUpload: true, acknowledge: "I_UNDERSTAND_PUBLIC_UPLOAD", wait: false };

test("vtScanUpload: sem aprovação humana o upload real é recusado, mesmo com a dupla confirmação do agente", async () => {
  const { vtScanUpload } = await import("../tools/vt-hash.js");
  const dir = await mkdtemp(join(tmpdir(), "vt-upload-"));
  const p = join(dir, "sample.bin");
  await writeFile(p, "abc");
  let called = false;
  const runner = async () => { called = true; return { ok: true, stdout: "{}" }; };
  const semCallback = await vtScanUpload({ path: p, ...CONFIRMACAO }, { runner });
  assert.equal(semCallback.ok, false);
  assert.equal(semCallback.uploaded, false);
  assert.match(semCallback.error, /aprovação humana/);
  const negada = await vtScanUpload({ path: p, ...CONFIRMACAO }, { runner, approve: async () => ({ ok: false, status: "pending", approvalId: "ap-2", mensagem: "aguardando aprovação" }) });
  assert.equal(negada.ok, false);
  assert.equal(negada.uploaded, false);
  assert.equal(negada.approvalId, "ap-2");
  assert.equal(called, false, "sem aprovação o vt nunca é chamado");
});

test("vtScanUpload: aprovação recebe o preview com sha256 do arquivo", async () => {
  const { vtScanUpload } = await import("../tools/vt-hash.js");
  const dir = await mkdtemp(join(tmpdir(), "vt-upload-"));
  const p = join(dir, "sample.bin");
  await writeFile(p, "abc");
  let visto = null;
  await vtScanUpload({ path: p, ...CONFIRMACAO }, {
    runner: async () => ({ ok: true, stdout: "{}" }),
    approve: async (preview) => { visto = preview; return { ok: true }; },
  });
  assert.equal(visto.sha256, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(visto.sizeBytes, 3);
});

test("vtScanUpload: arquivos sensíveis e pastas protegidas nunca chegam à aprovação nem ao vt", async () => {
  const { vtScanUpload } = await import("../tools/vt-hash.js");
  const dir = await mkdtemp(join(tmpdir(), "vt-upload-"));
  const alvos = [
    [".env.local"],
    [".env"],
    ["id_ed25519"],
    ["cert.pem"],
    ["chave.key"],
    ["senhas.kdbx"],
    ["extension-token.json"],
    [".ssh", "known_hosts_backup"],
    [".ssh", "qualquer.txt"],
    ["cofre", "nota.txt"],
    [".mcp-auth", "tokens.txt"],
  ];
  for (const partes of alvos) {
    const pasta = join(dir, ...partes.slice(0, -1));
    await mkdir(pasta, { recursive: true });
    const p = join(pasta, partes[partes.length - 1]);
    await writeFile(p, "segredo");
    let chamou = false;
    const r = await vtScanUpload({ path: p, ...CONFIRMACAO }, {
      runner: async () => { chamou = true; return { ok: true, stdout: "{}" }; },
      approve: async () => { chamou = true; return { ok: true }; },
    });
    assert.equal(r.ok, false, `${partes.join("/")} deveria ser recusado`);
    assert.equal(r.uploaded, false);
    assert.equal(chamou, false, `${partes.join("/")} não pode chegar à aprovação nem ao vt`);
    // O dry-run também recusa: o preview já vazaria nome e hash.
    const dry = await vtScanUpload({ path: p }, { runner: async () => ({ ok: true, stdout: "{}" }) });
    assert.equal(dry.ok, false, `${partes.join("/")} dry-run deveria ser recusado`);
  }
});

/* ---------- evidência em Markdown para o Obsidian ---------- */

function relatorioExemplo() {
  return {
    ok: true,
    command: "vt.hash.checkup",
    timestampUtc: "2026-12-05T10:00:00.000Z",
    summary: {
      requested: 2, succeeded: 1, failed: 1, cached: 0, networkCalls: 1,
      failures: [{ path: "C:/x/sumiu.exe", reason: "arquivo inexistente" }],
    },
    results: [
      {
        index: 0, path: "C:/x/ok.exe", ok: true, sha256: "a".repeat(64),
        verdict: "malicious", stats: { malicious: 3, suspicious: 1, undetected: 60 },
        engines: 64, label: "trojan.generic",
      },
      { index: 1, path: "C:/x/sumiu.exe", ok: false, reason: "arquivo inexistente" },
    ],
  };
}

test("buildVtEvidenceMarkdown gera frontmatter, tabela e falhas", () => {
  const md = buildVtEvidenceMarkdown(relatorioExemplo());
  assert.match(md, /^---\ntipo: evidencia-threat-intel/);
  assert.match(md, /fonte: VirusTotal \(hash-first\)/);
  assert.match(md, /# Evidência VirusTotal — 2026-12-05/);
  assert.match(md, /\*\*malicious: 1 · erro: 1\*\*/);
  assert.match(md, /\| ok\.exe \|/);
  assert.match(md, /trojan|malicious/);
  assert.match(md, /## Falhas/);
  assert.match(md, /sumiu\.exe/);
  // o aviso de que o arquivo nunca foi enviado deve estar presente
  assert.match(md, /nunca\*\* foi enviado|nunca/);
});

test("buildVtEvidenceMarkdown aceita lista pura e escapa pipes/newlines", () => {
  const md = buildVtEvidenceMarkdown([
    { path: "C:/x/a|b.exe", sha256: "b".repeat(64), ok: true, verdict: "clean", stats: { malicious: 0, suspicious: 0 }, engines: 60 },
  ]);
  assert.match(md, /a\\\|b\.exe/, "pipe escapado para não quebrar a tabela");
  assert.ok(md.includes("---"));
});

test("writeVtEvidenceNote grava dentro do vault e devolve caminho relativo", async () => {
  const { writeVtEvidenceNote } = await import("../tools/vt-hash.js");
  const home = process.env.USERPROFILE || process.env.HOME;
  const vault = join(home, "Projetos");
  const r = await writeVtEvidenceNote(relatorioExemplo(), { vaultPath: vault });
  try {
    assert.equal(r.ok, true);
    assert.match(r.relativePath, /^Mestre\/Evidencias-VT\/evidencia-vt-/);
    const abs = join(vault, ...r.relativePath.split("/"));
    const conteudo = await readFile(abs, "utf8");
    assert.match(conteudo, /evidencia-threat-intel/);
    assert.ok(r.bytes > 100);
  } finally {
    const abs = join(vault, ...r.relativePath.split("/"));
    await rm(abs, { force: true });
  }
});

test("writeVtEvidenceNote recusa vault protegido ou fora do home", async () => {
  const { writeVtEvidenceNote } = await import("../tools/vt-hash.js");
  await assert.rejects(
    () => writeVtEvidenceNote(relatorioExemplo(), { vaultPath: "C:/cofre" }),
    /pasta do usuário|protegida/,
  );
  const home = process.env.USERPROFILE || process.env.HOME;
  await assert.rejects(
    () => writeVtEvidenceNote(relatorioExemplo(), { vaultPath: join(home, "cofre") }),
    /protegida/,
  );
});

/* ---------- cota diária (ledger persistente) ---------- */

test("createQuotaLedger conta reservas e devolve o restante", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vt-quota-"));
  const ledger = createQuotaLedger({ file: join(dir, "q.json"), perDay: 3 });

  const s0 = await ledger.status();
  assert.equal(s0.used, 0);
  assert.equal(s0.remaining, 3);

  assert.equal((await ledger.reserve()).allowed, true);
  assert.equal((await ledger.reserve()).allowed, true);
  const r3 = await ledger.reserve();
  assert.equal(r3.allowed, true);
  assert.equal(r3.remaining, 0);

  const r4 = await ledger.reserve();
  assert.equal(r4.allowed, false, "estourou a cota do dia");
  assert.equal(r4.remaining, 0);

  const s = await ledger.status();
  assert.equal(s.used, 3, "reserva negada não incrementa");
  assert.equal(s.perDay, 3);
});

test("createQuotaLedger persiste em disco entre instâncias", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vt-quota-"));
  const file = join(dir, "q.json");
  const a = createQuotaLedger({ file, perDay: 10 });
  await a.reserve();
  await a.reserve();

  const b = createQuotaLedger({ file, perDay: 10 });
  const s = await b.status();
  assert.equal(s.used, 2, "estado vem do arquivo, não da memória");
});

test("createQuotaLedger reseta quando a data UTC muda", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vt-quota-"));
  const file = join(dir, "q.json");
  // grava dia anterior com contagem alta
  await writeFile(file, JSON.stringify({ date: "2020-01-01", count: 499 }), "utf8");
  const ledger = createQuotaLedger({ file, perDay: 500 });
  const s = await ledger.status();
  assert.equal(s.used, 0, "dia novo zera o contador");
  assert.equal(s.remaining, 500);
});

test("createQuotaLedger tolera arquivo corrompido", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vt-quota-"));
  const file = join(dir, "q.json");
  await writeFile(file, "{lixo", "utf8");
  const ledger = createQuotaLedger({ file, perDay: 5 });
  const s = await ledger.status();
  assert.equal(s.used, 0);
  assert.equal((await ledger.reserve()).allowed, true);
});

test("lookupFileHash bloqueia a chamada de rede quando a cota acabou", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vt-quota-"));
  const ledger = createQuotaLedger({ file: join(dir, "q.json"), perDay: 0 });
  let chamou = false;
  const r = await lookupFileHash(HASH_A, {
    quota: ledger,
    runner: async () => { chamou = true; return { ok: true, stdout: "{}" }; },
  });
  assert.equal(r.ok, false);
  assert.equal(r.quotaExceeded, true);
  assert.match(r.reason, /quota diaria/i);
  assert.equal(chamou, false, "não deve tocar na rede sem cota");
});

test("vtHashCheckup expõe quotaToday no summary", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vt-checkup-"));
  const ok = join(dir, "ok.txt");
  await writeFile(ok, "x");
  const r = await vtHashCheckup(
    { paths: [ok] },
    {
      cache: createVtCache({ dir: join(dir, "cache") }),
      limiter: createRateLimiter({ minIntervalMs: 0 }),
      runner: mockRunner(),
      quota: createQuotaLedger({ file: join(dir, "q.json"), perDay: 500 }),
    },
  );
  assert.equal(r.summary.quotaToday.used, 1);
  assert.equal(r.summary.quotaToday.remaining, 499);
  assert.equal(r.summary.quotaToday.perDay, 500);
});
