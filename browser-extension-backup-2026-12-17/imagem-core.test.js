import test from "node:test";
import assert from "node:assert/strict";
import {
  ACOES_IMAGEM, ehImagemAnalisavel, dimensoesAlvo, montarPromptTraducao,
  montarMemoriaImagem, executarAcaoImagem,
} from "./imagem-core.js";

test("ACOES_IMAGEM lista as 4 ações", () => {
  assert.deepEqual(ACOES_IMAGEM, ["ocr", "traduzir", "memoria", "chat"]);
});

test("ehImagemAnalisavel aceita http(s), data:image e blob; recusa o resto", () => {
  assert.equal(ehImagemAnalisavel("https://x.com/a.png"), true);
  assert.equal(ehImagemAnalisavel("http://x.com/a.jpg"), true);
  assert.equal(ehImagemAnalisavel("data:image/png;base64,AAA"), true);
  assert.equal(ehImagemAnalisavel("blob:https://x.com/uuid"), true);
  assert.equal(ehImagemAnalisavel("javascript:alert(1)"), false);
  assert.equal(ehImagemAnalisavel("data:text/html,<b>"), false);
  assert.equal(ehImagemAnalisavel("data:image/svg+xml;base64,AAA"), false);
  assert.equal(ehImagemAnalisavel("https://x.com/logo.svg?v=2"), false);
  assert.equal(ehImagemAnalisavel(""), false);
  assert.equal(ehImagemAnalisavel(null), false);
});

test("dimensoesAlvo reduz o maior lado a 2000 mantendo proporção", () => {
  assert.deepEqual(dimensoesAlvo(4000, 2000), { largura: 2000, altura: 1000 });
  assert.deepEqual(dimensoesAlvo(1000, 5000), { largura: 400, altura: 2000 });
  assert.deepEqual(dimensoesAlvo(800, 600), { largura: 800, altura: 600 });
  assert.throws(() => dimensoesAlvo(0, 10));
  assert.throws(() => dimensoesAlvo(NaN, 10));
});

test("montarPromptTraducao inclui o texto e o idioma", () => {
  const p = montarPromptTraducao("Hello world", "português");
  assert.match(p, /Hello world/);
  assert.match(p, /português/);
});

test("montarMemoriaImagem: vazio vira null; trunca e guarda origem", () => {
  assert.equal(montarMemoriaImagem({ texto: "   ", srcUrl: "x", pageUrl: "y" }), null);
  const m = montarMemoriaImagem({ texto: "a".repeat(900), srcUrl: "https://i/x.png", pageUrl: "https://p" });
  assert.equal(m.texto.length, 500);
  assert.match(m.origem, /https:\/\/i\/x\.png/);
});

function deps(over = {}) {
  const calls = [];
  const d = {
    calls,
    carregarImagem: async () => { calls.push("carregar"); return { blob: true }; },
    ocr: async () => { calls.push("ocr"); return "Texto da imagem"; },
    traduzir: async (prompt) => { calls.push("traduzir"); return "Translated"; },
    salvarMemoria: async (m) => { calls.push("salvar"); return { adicionada: true, memoria: m }; },
    abrirChat: async (p) => { calls.push(["chat", p]); },
    launcherOnline: async () => true,
    modeloVisao: async () => null,
    ...over,
  };
  return d;
}
const ctx = { srcUrl: "https://i/x.png", pageUrl: "https://p", tabId: 1 };

test("ocr devolve o texto", async () => {
  const r = await executarAcaoImagem("ocr", ctx, deps());
  assert.deepEqual(r, { ok: true, texto: "Texto da imagem" });
});

test("ocr sem texto: aviso e nada salvo na memória", async () => {
  const d = deps({ ocr: async () => "  \n " });
  const r = await executarAcaoImagem("memoria", ctx, d);
  assert.equal(r.ok, true);
  assert.equal(r.aviso, "Nenhum texto encontrado");
  assert.ok(!d.calls.includes("salvar"));
});

test("memoria salva o texto extraído", async () => {
  const d = deps();
  const r = await executarAcaoImagem("memoria", ctx, d);
  assert.equal(r.ok, true);
  assert.ok(d.calls.includes("salvar"));
});

test("traduzir com launcher offline: erro claro, OCR já rodou e texto é mantido", async () => {
  const d = deps({ launcherOnline: async () => false });
  const r = await executarAcaoImagem("traduzir", ctx, d);
  assert.equal(r.ok, false);
  assert.match(r.erro, /launcher/i);
  assert.equal(r.texto, "Texto da imagem");
  assert.ok(d.calls.includes("ocr"));
  assert.ok(!d.calls.includes("traduzir"));
});

test("traduzir online devolve a tradução", async () => {
  const r = await executarAcaoImagem("traduzir", ctx, deps());
  assert.equal(r.ok, true);
  assert.equal(r.texto, "Translated");
});

test("carregarImagem falhando vira erro, sem lançar", async () => {
  const d = deps({ carregarImagem: async () => { throw new Error("Site bloqueia a leitura"); } });
  const r = await executarAcaoImagem("ocr", ctx, d);
  assert.equal(r.ok, false);
  assert.match(r.erro, /bloqueia/);
});

test("chat sem modelo de visão abre o chat só com o texto do OCR", async () => {
  const d = deps();
  const r = await executarAcaoImagem("chat", ctx, d);
  assert.equal(r.ok, true);
  const chamada = d.calls.find((c) => Array.isArray(c) && c[0] === "chat");
  assert.ok(chamada);
  assert.equal(chamada[1].imagem, undefined);
  assert.match(chamada[1].texto, /Texto da imagem/);
  assert.match(r.aviso, /moondream2/);
});

test("chat com modelo de visão envia a imagem", async () => {
  const d = deps({ modeloVisao: async () => "moondream" });
  await executarAcaoImagem("chat", ctx, d);
  const chamada = d.calls.find((c) => Array.isArray(c) && c[0] === "chat");
  assert.ok(chamada[1].imagem);
  assert.equal(chamada[1].modelo, "moondream");
});

test("chat sem texto e sem modelo de visão: erro orientando", async () => {
  const d = deps({ ocr: async () => "" });
  const r = await executarAcaoImagem("chat", ctx, d);
  assert.equal(r.ok, false);
  assert.match(r.erro, /moondream2/);
});

test("ação desconhecida", async () => {
  const r = await executarAcaoImagem("xyz", ctx, deps());
  assert.equal(r.ok, false);
});
