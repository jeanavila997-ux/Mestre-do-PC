import test from "node:test";
import assert from "node:assert/strict";
import { playKokoro, authorizeKokoroOnce, getAudioSystem, saveAudioSystem } from "../../v10/chat-integrado/voice-output.js";

test("botão Kokoro solicita WAV autenticado e reproduz após a ação do usuário", async () => {
  let request;
  let played = false;
  const audio = { play: async () => { played = true; } };
  const result = await playKokoro("Olá, Jean", {
    fetchImpl: async (path, init) => {
      request = { path, init };
      return { ok: true, status: 200, blob: async () => new Blob(["wav"], { type: "audio/wav" }) };
    },
    createObjectURL: () => "blob:teste",
    createAudio: () => audio,
  });
  assert.equal(request.path, "/api/voice/kokoro");
  assert.equal(request.init.headers["X-Mestre-Client"], "v10-web");
  assert.equal(JSON.parse(request.init.body).text, "Olá, Jean");
  assert.equal(played, true);
  assert.equal(result.url, "blob:teste");
});

test("botão Kokoro não reproduz nem expõe corpo quando a rota falha", async () => {
  let played = false;
  await assert.rejects(playKokoro("Teste", {
    fetchImpl: async () => ({ ok: false, status: 502, text: async () => "detalhe interno" }),
    createObjectURL: () => "blob:teste",
    createAudio: () => ({ play: async () => { played = true; } }),
  }), /502|Voicebox|Kokoro/);
  assert.equal(played, false);
});

test("download do Kokoro exige consentimento uma única vez", async () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  let confirmations = 0;
  const confirm = async () => { confirmations += 1; return true; };
  assert.equal(await authorizeKokoroOnce({ storage, confirm }), true);
  assert.equal(await authorizeKokoroOnce({ storage, confirm }), true);
  assert.equal(confirmations, 1);
  const denied = { getItem: () => null, setItem: () => { throw new Error("não gravar"); } };
  assert.equal(await authorizeKokoroOnce({ storage: denied, confirm: async () => false }), false);
});

test("sistema de áudio padrão é Kokoro e persiste a escolha Whisper", () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  assert.equal(getAudioSystem(storage), "kokoro");
  assert.equal(saveAudioSystem("whisper", storage), "whisper");
  assert.equal(getAudioSystem(storage), "whisper");
  assert.equal(saveAudioSystem("outro", storage), "kokoro");
  assert.equal(getAudioSystem(storage), "kokoro");
});

test("erro JSON do launcher chega ao usuário com código e dica", async () => {
  const { KokoroClientError } = await import("../../v10/chat-integrado/voice-output.js");
  await assert.rejects(playKokoro("Teste", {
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      headers: { get: () => "application/json; charset=utf-8" },
      json: async () => ({ error: "Voicebox local não está rodando em http://127.0.0.1:17493.", code: "voicebox_offline", hint: "Abra o Voicebox." }),
    }),
  }), (error) => {
    assert.ok(error instanceof KokoroClientError);
    assert.equal(error.code, "voicebox_offline");
    assert.equal(error.status, 503);
    assert.match(error.message, /não está rodando/);
    assert.match(error.hint, /Abra o Voicebox/);
    return true;
  });
});

test("corpo de erro que não é JSON continua oculto", async () => {
  await assert.rejects(playKokoro("Teste", {
    fetchImpl: async () => ({ ok: false, status: 500, headers: { get: () => "text/html" }, text: async () => "<html>stack interna</html>" }),
  }), (error) => {
    assert.doesNotMatch(error.message, /stack interna/);
    assert.equal(error.code, "voicebox_error");
    return true;
  });
});

test("probeKokoro marca indisponível e o botão avisa que está offline", async () => {
  const { probeKokoro, getKokoroAvailability } = await import("../../v10/chat-integrado/voice-output.js");
  const offline = await probeKokoro({ force: true, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ available: false, code: "voicebox_offline", reason: "Voicebox não está rodando.", baseUrl: "http://127.0.0.1:17493" }) }) });
  assert.equal(offline.available, false);
  assert.equal(getKokoroAvailability().available, false);
  const online = await probeKokoro({ force: true, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ available: true, code: "ok", baseUrl: "http://127.0.0.1:17493" }) }) });
  assert.equal(online.available, true);
});

test("speakReply cai para a voz do navegador quando o Voicebox está offline", async () => {
  const { speakReply } = await import("../../v10/chat-integrado/voice-output.js");
  const falado = [];
  const synth = { speak: (u) => falado.push(u), cancel: () => {}, getVoices: () => [{ lang: "pt-BR", name: "Maria" }] };
  class Utterance { constructor(text) { this.text = text; this.addEventListener = () => {}; } }
  const result = await speakReply("**Olá**, Jean", {
    fetchImpl: async () => { throw new Error("fetch failed"); },
    speechSynthesis: synth,
    SpeechSynthesisUtterance: Utterance,
  });
  assert.equal(result.mode, "browser");
  assert.equal(falado.length, 1);
  assert.equal(falado[0].lang, "pt-BR");
  assert.doesNotMatch(falado[0].text, /\*\*/);
  assert.match(falado[0].text, /Olá, Jean/);

  const semVoz = { speak: async () => {}, cancel: () => {} };
  await assert.rejects(speakReply("Teste", {
    fetchImpl: async () => { throw new Error("fetch failed"); },
    speechSynthesis: semVoz,
    SpeechSynthesisUtterance: undefined,
  }), /launcher|áudio/i);
});
