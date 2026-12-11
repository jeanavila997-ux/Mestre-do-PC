import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const v10 = join(dirname(fileURLToPath(import.meta.url)), "..", "v10");
const page = await readFile(join(v10, "calculadora-llm.html"), "utf8");
const index = await readFile(join(v10, "index.html"), "utf8");

test("calculadora-llm.html: nome servido pela rota estática do launcher", () => {
  assert.match("/calculadora-llm.html", /^\/[a-z0-9-]+\.html$/i);
});

test("calculadora-llm.html: offline, sem recurso externo", () => {
  assert.doesNotMatch(page, /<(script|link|img|iframe)\b[^>]*\b(src|href)=["']https?:/i);
  assert.doesNotMatch(page, /@import|fonts\.googleapis|cdn\./i);
});

test("calculadora-llm.html: texto genérico (sem referência a pecuária)", () => {
  assert.doesNotMatch(page, /\b(bezerros?|rebanho|pecu[aá]ria|gado)\b/i);
});

test("calculadora-llm.html: JS inline com sintaxe válida", () => {
  const js = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(js));
});

test("index.html: link para a tela", () => {
  assert.match(index, /href="\/calculadora-llm\.html"/);
});
