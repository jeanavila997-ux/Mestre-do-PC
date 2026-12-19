/** Checagens estruturais da página de imagem (mesmo padrão do chat-page.test.js). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ler = (nome) => readFileSync(fileURLToPath(new URL(nome, import.meta.url)), "utf8");

test("imagem.html declara todos os ids usados e carrega os scripts certos", () => {
  const html = ler("imagem.html");
  const js = ler("imagem.js");
  assert.match(html, /<script type="module" src="imagem\.js"><\/script>/);
  assert.match(html, /<script src="vendor\/tesseract\/tesseract\.min\.js"><\/script>/);
  const usados = [...js.matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(usados.length >= 5);
  const faltando = [...new Set(usados)].filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(faltando, []);
});

test("imagem.js só importa módulos empacotados pelo build", () => {
  const js = ler("imagem.js");
  const build = ler("build.js");
  const importados = [...js.matchAll(/from "\.\/([^"]+\.js)"/g)].map((m) => m[1]);
  for (const f of ["imagem-core.js", "imagem-loader.js", "ocr.js", "memory-db.js", "mestre-api.js"]) {
    assert.ok(importados.includes(f), `deveria importar ${f}`);
  }
  assert.deepEqual([...new Set(importados)].filter((f) => !build.includes(`"${f}"`)), []);
  for (const f of ["imagem.html", "imagem.js"]) assert.ok(build.includes(`"${f}"`), `${f} fora do build`);
});

test("privacidade: traduz só no launcher local e sem URLs remotas de OCR", () => {
  const js = ler("imagem.js");
  assert.match(js, /providerId: "__somente-local__"/);
  const ocr = ler("ocr.js");
  assert.ok(!/https?:\/\//.test(ocr.replace(/\/\/.*$/gm, "")), "ocr.js não pode ter URL remota");
});

test("a extensão só injeta content script na busca do Hacker News", () => {
  assert.deepEqual(JSON.parse(ler("manifest.json")).content_scripts, [
    { matches: ["https://news.ycombinator.com/*"], js: ["hn-search.js"], run_at: "document_idle" },
  ]);
});
