const DEFAULT_VOICEBOX_URL = "http://127.0.0.1:17493";
const MAX_SPEECH_CHARS = 4000;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const PROBE_TIMEOUT_MS = 1500;

/**
 * Erro padronizado do Kokoro/Voicebox: carrega o status HTTP que a rota
 * /api/voice/kokoro deve devolver, um código estável para o cliente decidir o
 * fallback e uma dica em pt-BR sem expor corpo de resposta do Voicebox.
 */
export class KokoroError extends Error {
  constructor(message, { code = "kokoro_error", status = 502, hint = "", upstreamStatus = 0 } = {}) {
    super(message);
    this.name = "KokoroError";
    this.code = code;
    this.status = status;
    this.hint = hint;
    this.upstreamStatus = upstreamStatus;
  }
}

export function prepareSpeechText(input) {
  const text = String(input || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/[*_~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) {
    throw new KokoroError("Não há texto disponível para síntese de voz.", {
      code: "invalid_text",
      status: 400,
      hint: "A resposta ficou vazia ou só com código depois da limpeza para fala.",
    });
  }
  return text.slice(0, MAX_SPEECH_CHARS);
}

function voiceOptions(options = {}) {
  const baseUrl = String(options.baseUrl || process.env.VOICEBOX_URL || DEFAULT_VOICEBOX_URL).replace(/\/+$/, "");
  let parsed;
  try { parsed = new URL(baseUrl); }
  catch {
    throw new KokoroError(`VOICEBOX_URL inválida: ${baseUrl}`, {
      code: "voicebox_config",
      status: 500,
      hint: "Use http://127.0.0.1:17493 ou deixe a variável vazia.",
    });
  }
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.username || parsed.password) {
    throw new KokoroError("Kokoro exige Voicebox local em http://127.0.0.1; nenhum texto foi enviado.", {
      code: "voicebox_remote_refused",
      status: 400,
      hint: "Só aceitamos o Voicebox em loopback: nada de áudio ou texto sai desta máquina.",
    });
  }
  return {
    baseUrl,
    fetchImpl: options.fetchImpl || fetch,
    profileId: options.profileId || process.env.VOICEBOX_KOKORO_PROFILE_ID || "",
  };
}

function offlineError(config, error) {
  const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
  return new KokoroError(
    timedOut
      ? `O Voicebox local não respondeu em ${config.baseUrl} (tempo esgotado).`
      : `Voicebox local não está rodando em ${config.baseUrl}.`,
    {
      code: timedOut ? "voicebox_timeout" : "voicebox_offline",
      status: 503,
      hint: "Abra o Voicebox no PC e tente de novo; enquanto isso o chat usa a voz do navegador.",
    },
  );
}

async function voiceRequest(config, path, init = {}) {
  let response;
  const timeoutMs = init.method ? 180000 : 15000;
  try {
    response = await config.fetchImpl(`${config.baseUrl}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw offlineError(config, error);
  }
  if (!response.ok) {
    throw new KokoroError(`Voicebox retornou HTTP ${response.status} ao usar Kokoro do servidor local.`, {
      code: "voicebox_error",
      status: 502,
      upstreamStatus: response.status,
      hint: response.status === 404
        ? "Esta versão do Voicebox não tem a rota usada. Atualize o Voicebox ou defina VOICEBOX_KOKORO_PROFILE_ID."
        : "Confira o log do Voicebox: o modelo Kokoro (ou o perfil Dora pt-BR) pode não estar baixado.",
    });
  }
  return response;
}

function isKokoroPtProfile(profile) {
  const engine = profile?.default_engine || profile?.preset_engine || profile?.engine;
  const language = String(profile?.language || "").toLowerCase();
  return engine === "kokoro" && (!language || language === "pt" || language === "pt-br");
}

async function ensureProfile(config) {
  if (config.profileId) return config.profileId;
  const response = await voiceRequest(config, "/profiles");
  const payload = await response.json();
  const profiles = Array.isArray(payload) ? payload : (payload.profiles || []);
  const existing = profiles.find(isKokoroPtProfile);
  if (existing?.id) return existing.id;
  const created = await voiceRequest(config, "/profiles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Mestre Kokoro Dora PT",
      language: "pt",
      voice_type: "preset",
      preset_engine: "kokoro",
      preset_voice_id: "pf_dora",
      default_engine: "kokoro",
    }),
  });
  const profile = await created.json();
  const id = profile.id || profile.profile?.id;
  if (!id) {
    throw new KokoroError("Voicebox não retornou o ID do perfil Kokoro.", {
      code: "voicebox_profile",
      status: 502,
      hint: "Crie um perfil Kokoro pt-BR no Voicebox ou defina VOICEBOX_KOKORO_PROFILE_ID.",
    });
  }
  return id;
}

export async function generateKokoroSpeech(input, options = {}) {
  const config = voiceOptions(options);
  const text = prepareSpeechText(input);
  const profileId = await ensureProfile(config);
  const response = await voiceRequest(config, "/generate/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile_id: profileId, text, language: "pt", engine: "kokoro" }),
  });
  const contentType = String(response.headers?.get?.("content-type") || "audio/wav").split(";")[0];
  if (contentType.includes("json")) {
    throw new KokoroError("Voicebox retornou JSON em vez de áudio Kokoro.", {
      code: "voicebox_error",
      status: 502,
      hint: "O Voicebox aceitou o pedido mas não gerou áudio: veja o log dele.",
    });
  }
  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length === 0 || audio.length > MAX_AUDIO_BYTES) {
    throw new KokoroError("Voicebox retornou áudio vazio ou acima do limite.", {
      code: "voicebox_audio",
      status: 502,
      hint: "Tente um trecho menor; respostas longas são cortadas em 4000 caracteres.",
    });
  }
  return { audio, contentType, profileId, characters: text.length };
}

/**
 * Sonda rápida usada pela UI (GET /api/voice/kokoro/status) para saber se o
 * Voicebox responde antes de o usuário clicar em 🔊. Nunca lança.
 */
export async function probeVoicebox(options = {}) {
  let config;
  try { config = voiceOptions(options); }
  catch (error) {
    return {
      available: false,
      baseUrl: String(options.baseUrl || process.env.VOICEBOX_URL || DEFAULT_VOICEBOX_URL),
      code: error.code || "voicebox_config",
      reason: error.message,
      hint: error.hint || "",
    };
  }
  const startedAt = Date.now();
  try {
    const response = await config.fetchImpl(`${config.baseUrl}/profiles`, {
      signal: AbortSignal.timeout(Number(options.timeoutMs) || PROBE_TIMEOUT_MS),
    });
    const latencyMs = Date.now() - startedAt;
    if (!response.ok) {
      return {
        available: false,
        baseUrl: config.baseUrl,
        code: "voicebox_error",
        status: response.status,
        reason: `Voicebox respondeu HTTP ${response.status}.`,
        hint: "Confira o log do Voicebox: o modelo Kokoro pode não estar baixado.",
        latencyMs,
      };
    }
    const payload = await response.json().catch(() => []);
    const profiles = Array.isArray(payload) ? payload : (payload?.profiles || []);
    return {
      available: true,
      baseUrl: config.baseUrl,
      code: "ok",
      profiles: profiles.length,
      kokoroProfiles: profiles.filter(isKokoroPtProfile).length,
      latencyMs,
    };
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    return {
      available: false,
      baseUrl: config.baseUrl,
      code: timedOut ? "voicebox_timeout" : "voicebox_offline",
      reason: timedOut ? "Voicebox não respondeu a tempo." : "Voicebox não está rodando.",
      hint: "Abra o Voicebox no PC; sem ele o chat lê com a voz do navegador.",
      latencyMs: Date.now() - startedAt,
    };
  }
}

export { DEFAULT_VOICEBOX_URL, MAX_SPEECH_CHARS };
