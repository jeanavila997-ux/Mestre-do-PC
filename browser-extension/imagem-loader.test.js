import test from "node:test";
import assert from "node:assert/strict";
import { carregarImagem, dataUrlParaBlob } from "./imagem-loader.js";

const png = new Blob(["x"], { type: "image/png" });
function deps(over = {}) {
  const calls = [];
  return {
    calls,
    fetch: async () => { calls.push("fetch"); return { ok: true, blob: async () => png }; },
    executarNaAba: async () => { calls.push("aba"); return "data:image/png;base64,eA=="; },
    redimensionar: async (b) => { calls.push("redim"); return b; },
    ...over,
  };
}

test("http(s): usa fetch direto e redimensiona", async () => {
  const d = deps();
  const b = await carregarImagem("https://x.com/a.png", { tabId: 1 }, d);
  assert.equal(b.type, "image/png");
  assert.deepEqual(d.calls, ["fetch", "redim"]);
});

test("fetch falha (CORS): cai para a aba", async () => {
  const d = deps({ fetch: async () => { throw new TypeError("Failed to fetch"); } });
  const b = await carregarImagem("https://x.com/a.png", { tabId: 7 }, d);
  assert.equal(b.type, "image/png");
  assert.deepEqual(d.calls, ["aba", "redim"]);
});

test("resposta que não é imagem cai para a aba", async () => {
  const d = deps({ fetch: async () => ({ ok: true, blob: async () => new Blob(["<html>"], { type: "text/html" }) }) });
  await carregarImagem("https://x.com/a.png", { tabId: 1 }, d);
  assert.ok(d.calls.includes("aba"));
});

test("blob: pula o fetch e lê pela aba", async () => {
  const d = deps();
  await carregarImagem("blob:https://x.com/uuid", { tabId: 3 }, d);
  assert.deepEqual(d.calls, ["aba", "redim"]);
});

test("falha em tudo: erro claro", async () => {
  const d = deps({
    fetch: async () => { throw new Error("cors"); },
    executarNaAba: async () => { throw new Error("tainted"); },
  });
  await assert.rejects(() => carregarImagem("https://x.com/a.png", { tabId: 1 }, d), /bloqueia/i);
});

test("sem tabId e fetch falho: erro claro, sem chamar a aba", async () => {
  const d = deps({ fetch: async () => { throw new Error("cors"); } });
  await assert.rejects(() => carregarImagem("https://x.com/a.png", {}, d), /bloqueia/i);
  assert.ok(!d.calls.includes("aba"));
});

test("URL não suportada é recusada", async () => {
  await assert.rejects(() => carregarImagem("javascript:alert(1)", { tabId: 1 }, deps()), /suportad/i);
  await assert.rejects(() => carregarImagem("https://x.com/logo.svg", { tabId: 1 }, deps()), /suportad/i);
});

test("dataUrlParaBlob converte base64", async () => {
  const b = dataUrlParaBlob("data:image/png;base64,eA==");
  assert.equal(b.type, "image/png");
  assert.equal(await b.text(), "x");
  assert.throws(() => dataUrlParaBlob("nao-e-data-url"));
});
