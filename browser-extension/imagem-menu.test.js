import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ITENS_MENU_IMAGEM, acaoDoMenuImagem, montarPedidoImagem, ACOES_IMAGEM } from "./imagem-core.js";

const ler = (nome) => readFileSync(fileURLToPath(new URL(nome, import.meta.url)), "utf8");

test("um item de menu por ação, com ids estáveis", () => {
  assert.deepEqual(ITENS_MENU_IMAGEM.map((i) => i.acao), ACOES_IMAGEM);
  for (const i of ITENS_MENU_IMAGEM) {
    assert.equal(i.id, `mestre-img-${i.acao}`);
    assert.ok(i.title.length > 3);
  }
});

test("acaoDoMenuImagem mapeia ids e ignora o resto", () => {
  assert.equal(acaoDoMenuImagem("mestre-img-ocr"), "ocr");
  assert.equal(acaoDoMenuImagem("mestre-img-chat"), "chat");
  assert.equal(acaoDoMenuImagem("mestre-img"), null);
  assert.equal(acaoDoMenuImagem("mestre-diagnostico"), null);
});

test("montarPedidoImagem usa srcUrl, página e aba; recusa tipos não suportados", () => {
  const p = montarPedidoImagem("traduzir", { srcUrl: "https://x.com/a.png", pageUrl: "https://x.com/" }, { id: 9 });
  assert.deepEqual(p, { acao: "traduzir", src: "https://x.com/a.png", pageUrl: "https://x.com/", tabId: 9 });
  assert.equal(montarPedidoImagem("ocr", { srcUrl: "javascript:alert(1)" }, { id: 1 }), null);
  assert.equal(montarPedidoImagem("ocr", { srcUrl: "https://x.com/a.svg" }, { id: 1 }), null);
  assert.equal(montarPedidoImagem("xyz", { srcUrl: "https://x.com/a.png" }, { id: 1 }), null);
  assert.equal(montarPedidoImagem("ocr", {}, undefined), null);
});

test("background.js registra o menu de imagem e abre imagem.html via storage.session", () => {
  const bg = ler("background.js");
  assert.match(bg, /from "\.\/imagem-core\.js"/);
  assert.match(bg, /id: "mestre-img"[^}]*contexts: \["image"\]/);
  assert.match(bg, /ITENS_MENU_IMAGEM/);
  assert.match(bg, /pendingImagem:/);
  assert.match(bg, /imagem\.html\?id=/);
});

test("versão consistente nos três arquivos e README cita o menu", () => {
  const v = (f) => JSON.parse(ler(f)).version;
  const versao = v("package.json");
  assert.match(versao, /^1\.\d+\.\d+$/, "versão semver");
  assert.equal(v("manifest.json"), versao);
  assert.equal(v("manifest-firefox.json"), versao);
  assert.match(ler("README.md"), /Extrair texto/);
});
