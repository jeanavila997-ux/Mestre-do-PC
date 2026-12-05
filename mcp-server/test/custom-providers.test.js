import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

async function isolated(t) {
  const previous = process.env.MPC_PROVIDERS_FILE;
  const dir = mkdtempSync(join(process.cwd(), ".custom-providers-"));
  process.env.MPC_PROVIDERS_FILE = join(dir, "providers.json");
  const mod = await import(`../../v10/providers/index.js?custom=${Date.now()}-${Math.random()}`);
  t.after(() => {
    if (previous === undefined) delete process.env.MPC_PROVIDERS_FILE;
    else process.env.MPC_PROVIDERS_FILE = previous;
    rmSync(dir, { recursive: true, force: true });
  });
  return mod;
}

test("cria card personalizado remoto sem expor a chave na listagem", async (t) => {
  const mod = await isolated(t);
  const created = mod.createProvider({
    name: "  Minha API   Personalizada  ",
    baseUrl: "https://api.exemplo.com/v1/",
    model: "modelo-teste",
    apiKey: "sk-super-secreta",
    makeDefault: true,
  });
  assert.match(created.id, /^custom-minha-api-personalizada-[a-f0-9]{6}$/);
  assert.equal(created.defaultProvider, created.id);
  const card = mod.listProviders().providers.find((p) => p.id === created.id);
  assert.equal(card.name, "Minha API Personalizada");
  assert.equal(card.custom, true);
  assert.equal(card.local, false);
  assert.equal(card.configured, true);
  assert.equal(card.hasKey, true);
  assert.equal(JSON.stringify(card).includes("sk-super-secreta"), false);
  assert.equal(mod.getProvider(created.id).baseUrl, "https://api.exemplo.com/v1");
});

test("aceita API local sem chave e rejeita HTTP remoto ou dados inválidos", async (t) => {
  const mod = await isolated(t);
  const local = mod.createProvider({ name: "Meu servidor", baseUrl: "http://127.0.0.1:9999/v1", model: "qwen" });
  const card = mod.listProviders().providers.find((p) => p.id === local.id);
  assert.equal(card.local, true);
  assert.equal(card.needsKey, false);
  assert.equal(card.configured, true);
  assert.equal(card.enabled, true);
  assert.throws(() => mod.createProvider({ name: "Remota", baseUrl: "http://api.exemplo.com/v1", model: "x" }), /HTTPS/);
  assert.throws(() => mod.createProvider({ name: "x", baseUrl: "https://api.exemplo.com/v1", model: "x" }), /nome/i);
  assert.throws(() => mod.createProvider({ name: "Sem modelo", baseUrl: "https://api.exemplo.com/v1" }), /modelo/i);
  assert.throws(() => mod.updateProvider(local.id, { baseUrl: "http://remoto.exemplo/v1" }), /HTTPS/);
  assert.throws(() => mod.deleteProvider("openai"), /personalizados/);
});

test("remove somente o card personalizado e restaura o padrão", async (t) => {
  const mod = await isolated(t);
  const created = mod.createProvider({ name: "Temporária", baseUrl: "https://api.exemplo.com/v1", model: "x", makeDefault: true });
  assert.equal(mod.listProviders().defaultProvider, created.id);
  mod.deleteProvider(created.id);
  const listed = mod.listProviders();
  assert.equal(listed.providers.some((p) => p.id === created.id), false);
  assert.equal(listed.providers.some((p) => p.id === "openai"), true);
  assert.equal(listed.defaultProvider, "ollama");
});

test("chat e teste usam a API personalizada como OpenAI compatível", async (t) => {
  const mod = await isolated(t);
  const created = mod.createProvider({ name: "API teste", baseUrl: "https://api.exemplo.com/v1", model: "modelo-x", apiKey: "segredo" });
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "modelo-x" }] }), { status: 200 });
    return new Response(JSON.stringify({ choices: [{ message: { content: "funcionou" } }] }), { status: 200 });
  };
  try {
    const tested = await mod.testProvider(created.id);
    assert.equal(tested.ok, true);
    assert.deepEqual(tested.models, ["modelo-x"]);
    const answer = await mod.chat([{ role: "user", content: "oi" }], { provider: created.id });
    assert.equal(answer.content, "funcionou");
    assert.equal(calls[1].url, "https://api.exemplo.com/v1/chat/completions");
    assert.equal(calls[1].options.headers.Authorization, "Bearer segredo");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
