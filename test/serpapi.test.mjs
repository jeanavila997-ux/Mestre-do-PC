import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  buildSearchUrl,
  loadKey,
  normalizeResults,
  parseArgs,
  parseEnvValue,
  redactPayload,
  redactUrl,
} from "../scripts/serpapi.mjs";

const KEY = "a".repeat(64);

test("buildSearchUrl monta e codifica os parâmetros", () => {
  const url = new URL(
    buildSearchUrl({
      key: KEY,
      query: 'site:pastebin.com "aws_access_key"',
      engine: "google",
      num: 5,
      gl: "br",
      hl: "pt-br",
      tbs: "qdr:d",
    }),
  );

  assert.equal(url.origin + url.pathname, "https://serpapi.com/search.json");
  assert.equal(url.searchParams.get("api_key"), KEY);
  assert.equal(url.searchParams.get("q"), 'site:pastebin.com "aws_access_key"');
  assert.equal(url.searchParams.get("engine"), "google");
  assert.equal(url.searchParams.get("num"), "5");
  assert.equal(url.searchParams.get("gl"), "br");
  assert.equal(url.searchParams.get("hl"), "pt-br");
  assert.equal(url.searchParams.get("tbs"), "qdr:d");
});

test("buildSearchUrl rejeita entradas inválidas", () => {
  assert.throws(() => buildSearchUrl({ key: "", query: "x" }), /SERPAPI_KEY/);
  assert.throws(() => buildSearchUrl({ key: KEY, query: "   " }), /vazia/);
  assert.throws(() => buildSearchUrl({ key: KEY, query: "x", engine: "yahoo" }), /Engine/);
  assert.throws(() => buildSearchUrl({ key: KEY, query: "x", num: 0 }), /num/);
  assert.throws(() => buildSearchUrl({ key: KEY, query: "x", num: 101 }), /num/);
  assert.throws(() => buildSearchUrl({ key: KEY, query: "x", gl: "bra" }), /gl/);
  assert.throws(() => buildSearchUrl({ key: KEY, query: "x", tbs: "a b" }), /tbs/);
  assert.throws(() => buildSearchUrl({ key: KEY, query: "x", device: "tv" }), /device/);
});

test("redactUrl esconde a chave sem perder a consulta", () => {
  const url = buildSearchUrl({ key: KEY, query: "teste" });
  const redacted = redactUrl(url);
  assert.ok(!redacted.includes(KEY));
  assert.match(redacted, /api_key=\*\*\*/);
  assert.match(redacted, /q=teste/);
});

test("redactPayload remove api_key sem apagar o resto", () => {
  const safe = redactPayload({ api_key: "segredo", plan_name: "Free Plan", total_searches_left: 250 });
  assert.deepEqual(safe, { plan_name: "Free Plan", total_searches_left: 250 });
});

test("normalizeResults extrai resultados orgânicos e metadados", () => {
  const payload = {
    search_parameters: { q: "teste" },
    search_metadata: { status: "Success", total_time_taken: 0.42 },
    search_information: { total_results: 1234 },
    answer_box: { title: "Resposta", answer: "42", link: "https://example.com" },
    organic_results: [
      {
        title: "Primeiro",
        link: "https://example.com/1",
        snippet: "trecho 1",
        date: "1 dia atrás",
        source: { name: "Example" },
      },
      { title: "Sem link", snippet: "trecho 2" },
      { title: "Ignorado", link: "https://example.com/3" },
    ],
  };

  const out = normalizeResults(payload, { engine: "google", limit: 2 });
  assert.equal(out.query, "teste");
  assert.equal(out.status, "Success");
  assert.equal(out.total_results, 1234);
  assert.equal(out.time, 0.42);
  assert.equal(out.results.length, 2);
  assert.deepEqual(out.results[0], {
    title: "Primeiro",
    link: "https://example.com/1",
    snippet: "trecho 1",
    date: "1 dia atrás",
    source: "Example",
  });
  assert.equal(out.results[1].title, "Sem link");
  assert.equal(out.answer_box.answer, "42");
});

test("normalizeResults usa news_results e propaga erro", () => {
  const news = normalizeResults(
    { news_results: [{ title: "Manchete", link: "https://news.example/1", date: "hoje" }] },
    { engine: "google_news" },
  );
  assert.equal(news.engine, "google_news");
  assert.equal(news.results[0].title, "Manchete");

  assert.deepEqual(normalizeResults({ error: "Invalid API key" }), { error: "Invalid API key" });
});

test("parseEnvValue lê aspas, comentários e a primeira ocorrência", () => {
  const text = [
    "# SERPAPI_KEY=ignorada",
    "OUTRA=1",
    'SERPAPI_KEY="abc123"',
    "SERPAPI_KEY=segunda",
  ].join("\n");
  assert.equal(parseEnvValue(text, "SERPAPI_KEY"), "abc123");
  assert.equal(parseEnvValue("SERPAPI_KEY='x y'", "SERPAPI_KEY"), "x y");
  assert.equal(parseEnvValue("", "SERPAPI_KEY"), "");
});

test("loadKey prioriza o ambiente sobre o arquivo", () => {
  const dir = mkdtempSync(join(tmpdir(), "serpapi-test-"));
  const envFile = join(dir, ".env.local");
  try {
    writeFileSync(envFile, "SERPAPI_KEY=do-arquivo\n");
    assert.equal(loadKey({ env: { SERPAPI_KEY: "do-ambiente" }, envFile }), "do-ambiente");
    assert.equal(loadKey({ env: {}, envFile }), "do-arquivo");
    assert.equal(loadKey({ env: {}, envFile: join(dir, "ausente") }), "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("parseArgs aceita flags, posicional e rejeita opção desconhecida", () => {
  const options = parseArgs(["-q", "teste", "-e", "bing", "-n", "3", "--dry-run"]);
  assert.equal(options.query, "teste");
  assert.equal(options.engine, "bing");
  assert.equal(options.num, 3);
  assert.equal(options.dryRun, true);

  assert.equal(parseArgs(["consulta posicional"]).query, "consulta posicional");
  assert.throws(() => parseArgs(["--nope"]), /desconhecida/);
  assert.throws(() => parseArgs(["-q"]), /Falta valor/);
});
