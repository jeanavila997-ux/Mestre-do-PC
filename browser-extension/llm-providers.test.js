import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MODELOS_SUGERIDOS,
  ProviderStore,
  chatCompletion,
  normalizeProvider,
  paraContentsGemini,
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

test("normalizeProvider: tipo gemini usa URL padrão, exige HTTPS e API key", () => {
  const p = normalizeProvider({ nome: "Gemini", tipo: "gemini", apiKey: " AIza_abc " });
  assert.equal(p.tipo, "gemini");
  assert.equal(p.baseUrl, "https://generativelanguage.googleapis.com/v1beta");
  assert.equal(p.apiKey, "AIza_abc");

  // Base URL própria é preservada; modelo é a dica padrão (não imposto).
  const custom = normalizeProvider({ nome: "Vertex prox", tipo: "gemini", baseUrl: "https://proxy.test/v1/gemini/", model: "gemini-2.0-flash", apiKey: "k" });
  assert.equal(custom.baseUrl, "https://proxy.test/v1/gemini");
  assert.equal(custom.model, "gemini-2.0-flash");
  assert.equal(MODELOS_SUGERIDOS.gemini, "gemini-2.0-flash");

  // HTTPS obrigatório (sem exceção de localhost neste tipo).
  assert.throws(
    () => normalizeProvider({ nome: "Gemini", tipo: "gemini", baseUrl: "http://127.0.0.1:8080", apiKey: "k" }),
    /HTTPS/i,
  );
  // API key obrigatória.
  assert.throws(
    () => normalizeProvider({ nome: "Gemini", tipo: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta" }),
    /API key/i,
  );
});

test("paraContentsGemini traduz messages para contents e systemInstruction", () => {
  assert.deepEqual(
    paraContentsGemini([
      { role: "system", content: "Você é útil." },
      { role: "user", content: "oi" },
      { role: "assistant", content: "olá" },
      { role: "user", content: "tchau" },
    ]),
    {
      contents: [
        { role: "user", parts: [{ text: "oi" }] },
        { role: "model", parts: [{ text: "olá" }] },
        { role: "user", parts: [{ text: "tchau" }] },
      ],
      systemInstruction: { parts: [{ text: "Você é útil." }] },
    },
  );
  // Sem system: só contents. Vazio: só lista vazia.
  const semSistema = paraContentsGemini([{ role: "user", content: "oi" }]);
  assert.deepEqual(semSistema.contents, [{ role: "user", parts: [{ text: "oi" }] }]);
  assert.equal(semSistema.systemInstruction, undefined);
  assert.deepEqual(paraContentsGemini(null), { contents: [] });
});

test("chatCompletion com gemini: POST generateContent, header x-goog-api-key e resposta", async () => {
  const chamadas = [];
  const fetchFalso = async (url, init) => {
    chamadas.push({ url, init });
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "parte 1" }, { text: " parte 2" }] } }],
      }),
    };
  };
  const provedor = normalizeProvider({ nome: "Gemini", tipo: "gemini", model: "gemini-2.0-flash", apiKey: "AIza_secret" });
  const texto = await chatCompletion(
    provedor,
    {
      messages: [
        { role: "system", content: "Seja breve." },
        { role: "user", content: "oi" },
      ],
      temperature: 0.2,
      maxTokens: 100,
    },
    fetchFalso,
  );
  assert.equal(texto, "parte 1 parte 2");
  const { url, init } = chamadas[0];
  assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent");
  assert.equal(init.headers["x-goog-api-key"], "AIza_secret");
  assert.equal(init.headers.Authorization, undefined);
  const corpo = JSON.parse(init.body);
  assert.deepEqual(corpo.contents, [{ role: "user", parts: [{ text: "oi" }] }]);
  assert.deepEqual(corpo.systemInstruction, { parts: [{ text: "Seja breve." }] });
  assert.equal(corpo.generationConfig.temperature, 0.2);
  assert.equal(corpo.generationConfig.maxOutputTokens, 100);

  // Sem modelo no provedor nem na chamada: cai no sugerido; sem opções: sem generationConfig.
  const r = await chatCompletion(
    normalizeProvider({ nome: "Gemini", tipo: "gemini", apiKey: "k" }),
    { messages: [{ role: "user", content: "x" }] },
    fetchFalso,
  );
  assert.ok(chamadas[1].url.endsWith("/models/gemini-2.0-flash:generateContent"));
  assert.equal(JSON.parse(chamadas[1].init.body).generationConfig, undefined);
  assert.equal(r, "parte 1 parte 2");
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

test("chatCompletion com gemini: erro HTTP não vaza a API key", async () => {
  // A API do Google ecoa o cabeçalho na mensagem de erro; a chave não pode vazar.
  const eco = { error: { code: 400, message: "API key AIza_secret_leaked is not valid." } };
  const fetchFalso = async () => ({ ok: false, status: 400, json: async () => eco });
  await assert.rejects(
    () => chatCompletion(
      normalizeProvider({ nome: "Gemini", tipo: "gemini", apiKey: "AIza_secret_leaked" }),
      { messages: [{ role: "user", content: "oi" }] },
      fetchFalso,
    ),
    (err) => {
      assert.match(err.message, /is not valid/);
      assert.equal(err.message.includes("AIza_secret_leaked"), false);
      return true;
    },
  );

  // Erro sem corpo interpretável: usa o status, sem chave.
  const vazio = async () => ({ ok: false, status: 429, json: async () => { throw new Error("sem json"); } });
  await assert.rejects(
    () => chatCompletion(
      normalizeProvider({ nome: "Gemini", tipo: "gemini", apiKey: "AIza_k2" }),
      { messages: [{ role: "user", content: "oi" }] },
      vazio,
    ),
    /Gemini: HTTP 429/,
  );
});
