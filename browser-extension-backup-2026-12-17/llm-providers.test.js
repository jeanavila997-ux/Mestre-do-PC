import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ProviderStore,
  chatCompletion,
  normalizeProvider,
  permissionOrigin,
} from "./llm-providers.js";

/** Storage fake com a mesma assinatura de chrome.storage.local. */
function fakeStorage() {
  const dados = new Map();
  return {
    async get(keys) {
      const out = {};
      for (const k of keys) if (dados.has(k)) out[k] = structuredClone(dados.get(k));
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) dados.set(k, structuredClone(v));
    },
    _dados: dados,
  };
}

test("normalizeProvider: valida, normaliza URL e bloqueia http remoto", () => {
  const p = normalizeProvider({
    nome: "  Groq ", tipo: "openai", baseUrl: "api.groq.com/openai/v1/", model: "llama-3.1-8b-instant", apiKey: "gsk_123",
  });
  assert.equal(p.nome, "Groq");
  assert.equal(p.baseUrl, "https://api.groq.com/openai/v1");
  assert.equal(p.tipo, "openai");
  assert.equal(p.model, "llama-3.1-8b-instant");

  assert.throws(() => normalizeProvider({ nome: "", baseUrl: "https://x.com" }), /nome/i);
  assert.throws(() => normalizeProvider({ nome: "x", baseUrl: "" }), /URL/i);
  assert.throws(() => normalizeProvider({ nome: "x", baseUrl: "https://exemplo com espaço.com" }), /inv[aá]lida/iu);
  assert.throws(() => normalizeProvider({ nome: "x", baseUrl: "http://api.remote.com" }), /HTTPS/i);

  // HTTP é aceito apenas para APIs locais (localhost/127.0.0.1).
  const local = normalizeProvider({ nome: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1", model: "qwen" });
  assert.equal(local.baseUrl, "http://127.0.0.1:1234/v1");

  assert.equal(permissionOrigin("https://api.groq.com/openai/v1"), "https://api.groq.com/*");
});

test("ProviderStore: add, editar, ativar, remover e preservar chave", async () => {
  const storage = fakeStorage();
  const store = new ProviderStore(storage);
  const a = normalizeProvider({ nome: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.1-8b-instant", apiKey: "gsk_a" });
  const { provider: savedA } = await store.save(a, { ativar: true });
  assert.ok(savedA.id, "novo provedor ganha id");
  assert.equal((await store.getActive()).id, savedA.id);

  const storageB = await store.save(normalizeProvider({ nome: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1", model: "qwen" }));
  assert.ok(storageB.activeId !== storageB.provider.id, "ativar:false não troca a ativa quando já existe");

  await store.setActive(storageB.provider.id);
  assert.equal((await store.getActive()).nome, "LM Studio");

  // Edição sem chave: preserva a chave já salva.
  await store.save({ ...savedA, apiKey: "" });
  const aposEdicao = (await store.list()).find((x) => x.id === savedA.id);
  assert.equal(aposEdicao.apiKey, "gsk_a");

  await store.remove(savedA.id);
  assert.equal((await store.list()).length, 1);
  assert.equal((await store.getActive()).id, storageB.provider.id);

  await assert.rejects(() => store.setActive("id-inexistente"), /não encontrado/i);
});

test("chatCompletion: POST correto, Bearer e extração da resposta", async () => {
  const chamadas = [];
  const fetchFalso = async (url, init) => {
    chamadas.push({ url, init });
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: "resposta ok" } }] }),
    };
  };
  const texto = await chatCompletion(
    { nome: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.1-8b-instant", apiKey: "gsk_x" },
    { messages: [{ role: "user", content: "oi" }] },
    fetchFalso,
  );
  assert.equal(texto, "resposta ok");
  const { url, init } = chamadas[0];
  assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(init.headers.Authorization, "Bearer gsk_x");
  const corpo = JSON.parse(init.body);
  assert.equal(corpo.model, "llama-3.1-8b-instant");
  assert.equal(corpo.stream, false);
  assert.deepEqual(corpo.messages, [{ role: "user", content: "oi" }]);

  // Sem apiKey: nenhum header Authorization.
  await chatCompletion(
    { nome: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1", model: "qwen" },
    { messages: [{ role: "user", content: "oi" }] },
    fetchFalso,
  );
  assert.equal(chamadas[1].init.headers.Authorization, undefined);
});

test("chatCompletion: erro da API vira mensagem útil, sem expor a chave", async () => {
  const fetchFalso = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ error: { message: "chave inválida" } }),
  });
  await assert.rejects(
    () => chatCompletion(
      { nome: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "m", apiKey: "gsk_secreta" },
      { messages: [{ role: "user", content: "oi" }] },
      fetchFalso,
    ),
    (err) => {
      assert.match(err.message, /chave inválida/);
      assert.equal(err.message.includes("gsk_secreta"), false);
      return true;
    },
  );
});
