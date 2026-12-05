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
