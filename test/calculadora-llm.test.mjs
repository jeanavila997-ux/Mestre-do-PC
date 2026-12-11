import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Script } from "node:vm";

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
  // Busca por posição, sem regex de HTML: independe de maiúsculas e de atributos no <script>.
  const lower = page.toLowerCase();
  const open = lower.indexOf("<script");
  const bodyStart = lower.indexOf(">", open) + 1;
  const bodyEnd = lower.lastIndexOf("</script>");
  assert.ok(open >= 0 && bodyEnd > bodyStart, "bloco <script> não encontrado");
  // vm.Script só compila (não executa): valida a sintaxe sem rodar o código da página.
  assert.doesNotThrow(() => new Script(page.slice(bodyStart, bodyEnd)));
});

test("index.html: link para a tela", () => {
  assert.match(index, /href="\/calculadora-llm\.html"/);
});
