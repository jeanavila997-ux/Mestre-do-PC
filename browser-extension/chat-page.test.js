/**
 * Checagens estruturais da página de chat: todo element.getElementById usado
 * pelo chat.js precisa existir no chat.html e o módulo precisa ser o mesmo
 * arquivo empacotado. Evita "null.addEventListener" depois de editar o HTML.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ler = (nome) => readFileSync(fileURLToPath(new URL(nome, import.meta.url)), "utf8");

test("chat.html carrega chat.js e declara todos os ids usados pelo script", () => {
  const html = ler("chat.html");
  const js = ler("chat.js");
  assert.match(html, /<script type="module" src="chat\.js"><\/script>/);
  const usados = [...js.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(usados.length > 10, "esperado vários ids no chat.js");
  const faltando = [...new Set(usados)]
    .filter((id) => !html.includes(`id="${id}"`))
    // ids criados em tempo de execução (ex.: msgPendente) são válidos.
    .filter((id) => !js.includes(`id = "${id}"`));
  assert.deepEqual(faltando, [], "ids ausentes no chat.html");
});

test("chat.js só usa módulos que o build empacota", () => {
  const js = ler("chat.js");
  const build = ler("build.js");
  const importados = [...js.matchAll(/from "\.\/([^"]+\.js)"/g)].map((m) => m[1]);
  assert.ok(importados.includes("chat-core.js"));
  const fora = [...new Set(importados)].filter((f) => !build.includes(`"${f}"`));
  assert.deepEqual(fora, [], "módulo importado fora do pacote");
});

test("CSS do painel de habilidades e ações de mensagem existe", () => {
  const html = ler("chat.html");
  for (const seletor of [".painel", ".hab-nome", ".hab-acoes", ".msg-acoes", ".painel-lista"]) {
    assert.ok(html.includes(seletor), "falta estilo " + seletor);
  }
});

test("manifest declara painel lateral e sidebar (Chrome + Firefox)", () => {
  const chrome = JSON.parse(ler("manifest.json"));
  assert.ok(chrome.permissions.includes("sidePanel"), "permissão sidePanel");
  assert.equal(chrome.side_panel?.default_path, "chat.html");
  assert.ok(!chrome.permissions.includes("<all_urls>"), "sem permissão ampla");
  const firefox = JSON.parse(ler("manifest-firefox.json"));
  assert.equal(firefox.sidebar_action?.default_panel, "chat.html");
  assert.equal(firefox.version, chrome.version, "versões alinhadas");
  assert.equal(chrome.version, JSON.parse(ler("package.json")).version);
});

test("chat.html tem layout para painel estreito e alvo da página", () => {
  const html = ler("chat.html");
  assert.match(html, /@media \(max-width: 520px\)/);
  assert.ok(html.includes('id="alvoPagina"'));
  const js = ler("chat.js");
  assert.match(js, /chrome\.sidePanel|tabs\.onActivated/);
  assert.match(js, /storage\.session\.get\("pendingPrompt"\)/);
});

test("chat mantém entrada acessível e configurações recolhíveis sem perder controles", () => {
  const html = ler("chat.html");
  assert.match(html, /<details class="configuracao">/);
  assert.match(html, /\[hidden\]\s*\{\s*display:\s*none\s*!important/);
  assert.match(html, /<textarea[^>]+aria-label="Mensagem para a IA"/);
  assert.match(html, /aria-describedby="dicaEnvio contador"/);
  for (const id of ["btnOptions", "btnExportarConversa", "btnLimpar", "btnFecharPainel"]) {
    assert.match(html, new RegExp(`<button[^>]+id="${id}"[^>]+aria-label="[^"]+"`));
  }
  assert.match(html, /id="btnPainel"[^>]+aria-expanded="false"[^>]+aria-controls="painel"/);
  assert.match(html, /id="lista"[^>]+role="log"/);
});

test("popup prefere o painel lateral e mantém fallback em aba", () => {
  const popup = ler("popup.js");
  assert.match(popup, /chrome\.sidePanel\?\.open/);
  assert.match(popup, /chrome\.tabs\.create\(\{ url: "chat\.html" \+ query \}\)/);
  const bg = ler("background.js");
  assert.match(bg, /abrirChat\(\{/);
  assert.match(bg, /pendingPrompt/);
});
