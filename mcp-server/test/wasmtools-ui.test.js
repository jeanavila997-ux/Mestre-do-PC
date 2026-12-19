import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import vm from "node:vm";

const root = fileURLToPath(new URL("../../", import.meta.url));

function extractInlineScripts(html) {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
}

test("wasmtools.html existe, respeita CSP local e tem sintaxe JS válida", async () => {
  const html = await readFile(join(root, "v10", "wasmtools.html"), "utf8");
  assert.doesNotMatch(html, /<script[^>]+src=/i, "não deve carregar scripts externos (CSP)");
  assert.doesNotMatch(html, /<link[^>]+href="https?:\/\//i, "não deve carregar CSS/fontes externas (CSP)");
  assert.match(html, /href="\/"/, "link de retorno ao painel");
  assert.match(html, /https:\/\/github\.com\/wasmtools\/wasmtools/);
  assert.match(html, /https:\/\/github\.com\/wasmtools\/office-web/);

  const scripts = extractInlineScripts(html);
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0], { filename: "wasmtools.html" }));

  const slugs = [...scripts[0].matchAll(/slug:\s*"([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.ok(slugs.length >= 100, `esperado >= 100 ferramentas no catálogo, obteve ${slugs.length}`);
  assert.equal(new Set(slugs).size, slugs.length, "slugs duplicados em wasmtools.html");
  for (const cat of ["ai", "image", "video", "audio", "pdf", "docs", "dev"]) {
    assert.match(scripts[0], new RegExp(`cat:\\s*"${cat}"`), `categoria ${cat} presente`);
  }
});

test("index.html integra Wasm Tools no cabeçalho, na aba IA e nos repositórios", async () => {
  const html = await readFile(join(root, "v10", "index.html"), "utf8");
  assert.match(html, /href="\/wasmtools\.html"/, "botão para /wasmtools.html no cabeçalho");
  assert.match(html, /id:\s*"cat-wasmtools"/, "categoria cat-wasmtools presente em UI_ONLY");
  assert.match(html, /CATEGORIAS_UI_IA\s*=\s*\[[^\]]*"cat-wasmtools"/, "cat-wasmtools mapeada na aba IA");
  assert.match(html, /\["wasmtools\/wasmtools",\s*"git clone https:\/\/github\.com\/wasmtools\/wasmtools\.git"/);
  assert.match(html, /\["wasmtools\/office-web",\s*"git clone https:\/\/github\.com\/wasmtools\/office-web\.git"/);
  assert.match(html, /meta\.kind === "webtool"/, "renderização dedicada para cards webtool");

  const scripts = extractInlineScripts(html);
  assert.ok(scripts.length >= 1);
  for (const [idx, code] of scripts.entries()) {
    assert.doesNotThrow(() => new vm.Script(code, { filename: `index.html#${idx}` }));
  }
});
