const AUDIO_SYSTEM_KEY = "mestre.audioSystem";
const STATUS_PATH = "/api/voice/kokoro/status";
const AVAILABILITY_TTL_MS = 60_000;
const FALLBACK_CODES = new Set([
  "voicebox_offline",
  "voicebox_timeout",
  "voicebox_error",
  "voicebox_audio",
  "voicebox_profile",
  "launcher_offline",
]);

let availabilityCache = null; // { available, reason, hint, baseUrl, at }
let availabilityRequest = null;

export function getAudioSystem(storage) {
  const store = storage || globalThis.localStorage;
  try {
    return store && store.getItem(AUDIO_SYSTEM_KEY) === "whisper" ? "whisper" : "kokoro";
  } catch { return "kokoro"; }
}

export function saveAudioSystem(system, storage) {
  const store = storage || globalThis.localStorage;
  const value = system === "whisper" ? "whisper" : "kokoro";
  try { if (store) store.setItem(AUDIO_SYSTEM_KEY, value); } catch { /* sem persistência */ }
  return value;
}

export async function authorizeKokoroOnce(options = {}) {
  const storage = options.storage || globalThis.localStorage;
  const key = "mestre.kokoroDownloadApproved";
  try { if (storage.getItem(key) === "1") return true; } catch { /* segue para confirmação */ }
  if (typeof options.confirm !== "function") return false;
  const approved = await options.confirm();
  if (!approved) return false;
  try { storage.setItem(key, "1"); } catch { /* consentimento vale só para esta vez */ }
  return true;
}

/** Erro de cliente do Kokoro: mantém o `code` do servidor para decidir o fallback. */
export class KokoroClientError extends Error {
  constructor(message, { code = "voicebox_error", status = 0, hint = "" } = {}) {
    super(message);
    this.name = "KokoroClientError";
    this.code = code;
    this.status = status;
    this.hint = hint;
  }
}

function cleanText(value, max = 240) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function cleanCode(value) {
  const code = String(value ?? "");
  return /^[a-z0-9_]{1,48}$/.test(code) ? code : "";
}

/**
 * Só reaproveita JSON estruturado do launcher ({ error, code, hint }).
 * Corpo texto puro (HTML de proxy, stack trace) é ignorado de propósito.
 */
async function readErrorPayload(response) {
  try {
    const type = String(response?.headers?.get?.("content-type") || "");
    if (!type.includes("json") || typeof response.json !== "function") return {};
    const payload = await response.json();
    if (!payload || typeof payload !== "object") return {};
    return {
      message: cleanText(payload.error || payload.message),
      code: cleanCode(payload.code),
      hint: cleanText(payload.hint),
    };
  } catch { return {}; }
}

function markAvailability(available, detail = {}) {
  availabilityCache = {
    available,
    reason: cleanText(detail.message || detail.reason, 200),
    hint: cleanText(detail.hint, 200),
    baseUrl: detail.baseUrl || availabilityCache?.baseUrl || "",
    at: Date.now(),
  };
  return availabilityCache;
}

/** Última sondagem conhecida (sem disparar rede). */
export function getKokoroAvailability() {
  if (!availabilityCache) return null;
  if (Date.now() - availabilityCache.at > AVAILABILITY_TTL_MS) return null;
  return availabilityCache;
}

/** Sonda o Voicebox pelo launcher; uma requisição por vez, cache de 60 s. */
export async function probeKokoro(options = {}) {
  const cached = getKokoroAvailability();
  if (cached && options.force !== true) return cached;
  if (availabilityRequest) return availabilityRequest;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  availabilityRequest = (async () => {
    try {
      const response = await fetchImpl(STATUS_PATH, { headers: { "X-Mestre-Client": "v10-web" } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && !("available" in data)) {
        return markAvailability(false, { message: `Status do Kokoro retornou HTTP ${response.status}.`, baseUrl: data.baseUrl });
      }
      return markAvailability(Boolean(data.available), data);
    } catch (error) {
      return markAvailability(false, { message: "Launcher não respondeu ao status do Kokoro.", baseUrl: "" });
    } finally {
      availabilityRequest = null;
    }
  })();
  return availabilityRequest;
}

export async function playKokoro(text, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  let response;
  try {
    response = await fetchImpl("/api/voice/kokoro", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mestre-Client": "v10-web", ...(options.headers || {}) },
      body: JSON.stringify({ text: String(text || "") }),
    });
  } catch (error) {
    markAvailability(false, { message: "Launcher não respondeu ao pedido de áudio." });
    throw new KokoroClientError("launcher não respondeu ao pedido de áudio.", {
      code: "launcher_offline",
      status: 0,
      hint: "Confira se o Mestre do PC está no ar em http://127.0.0.1:7777.",
    });
  }
  if (!response.ok) {
    const detail = await readErrorPayload(response);
    const code = detail.code || (response.status === 503 ? "voicebox_offline" : "voicebox_error");
    markAvailability(false, { ...detail, message: detail.message });
    throw new KokoroClientError(detail.message || `Voicebox retornou HTTP ${response.status}.`, {
      code,
      status: response.status,
      hint: detail.hint,
    });
  }
  const blob = await response.blob();
  if (!blob || blob.size === 0) throw new KokoroClientError("Kokoro retornou áudio vazio.", { code: "voicebox_audio", status: 502 });
  markAvailability(true);
  const createObjectURL = options.createObjectURL || URL.createObjectURL.bind(URL);
  const createAudio = options.createAudio || ((url) => new Audio(url));
  const url = createObjectURL(blob);
  const audio = createAudio(url);
  const revoke = () => {
    try { (options.revokeObjectURL || URL.revokeObjectURL.bind(URL))(url); } catch { /* já revogado */ }
  };
  try { await audio.play(); }
  catch (error) {
    try { audio.pause?.(); } catch { /* sem player */ }
    revoke();
    throw new KokoroClientError("O navegador bloqueou a reprodução do áudio.", {
      code: "playback_blocked",
      status: 0,
      hint: "Clique de novo no botão para liberar o áudio.",
    });
  }
  return {
    audio,
    url,
    revoke,
    stop: () => {
      try { audio.pause(); } catch { /* já parado */ }
      revoke();
    },
  };
}

/** Remove Markdown o suficiente para a voz do navegador não ler "asterisco asterisco". */
function speechPlainText(input, max = 4000) {
  const text = String(input || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_~>|#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, max);
}

export function browserSpeechAvailable(options = {}) {
  const synth = options.speechSynthesis || globalThis.speechSynthesis;
  const Utterance = options.SpeechSynthesisUtterance || globalThis.SpeechSynthesisUtterance;
  return Boolean(synth && typeof synth.speak === "function" && typeof Utterance === "function");
}

export function speakWithBrowserVoice(text, options = {}) {
  const synth = options.speechSynthesis || globalThis.speechSynthesis;
  const Utterance = options.SpeechSynthesisUtterance || globalThis.SpeechSynthesisUtterance;
  if (!synth || typeof Utterance !== "function") throw new KokoroClientError("Este navegador não tem voz local.", { code: "no_browser_voice" });
  const utterance = new Utterance(speechPlainText(text));
  utterance.lang = "pt-BR";
  utterance.rate = Number(options.rate) || 1;
  const voices = typeof synth.getVoices === "function" ? (synth.getVoices() || []) : [];
  const ptVoice = voices.find((voice) => /pt[-_]BR/i.test(voice.lang || "")) || voices.find((voice) => /^pt/i.test(voice.lang || ""));
  if (ptVoice) utterance.voice = ptVoice;
  try { synth.cancel(); } catch { /* nada falando */ }
  synth.speak(utterance);
  return {
    utterance,
    stop: () => { try { synth.cancel(); } catch { /* já parado */ } },
  };
}

/**
 * Reproduz a resposta: Voicebox/Kokoro primeiro e, quando o Voicebox está
 * offline (ou falha), a voz local do navegador. O erro original vai em
 * `error` para a UI explicar o que aconteceu.
 */
export async function speakReply(text, options = {}) {
  try {
    return { mode: "kokoro", playback: await playKokoro(text, options) };
  } catch (error) {
    const allowFallback = options.fallbackToBrowserSpeech !== false
      && FALLBACK_CODES.has(error?.code)
      && browserSpeechAvailable(options);
    if (!allowFallback) throw error;
    return { mode: "browser", voice: speakWithBrowserVoice(text, options), error };
  }
}

export function describeKokoroError(error) {
  const message = cleanText(error?.message || error, 300) || "falha desconhecida.";
  const hint = cleanText(error?.hint, 200);
  return hint && !message.includes(hint) ? `${message} ${hint}` : message;
}

function stopPlayback(state) {
  if (!state) return;
  try { state.stop?.(); } catch { /* já parado */ }
}

export function attachKokoroButton(container, text, options = {}) {
  if (getAudioSystem(options.storage) === "whisper") return null;
  if (!container || !String(text || "").trim() || container.querySelector(".kokoro-play")) return null;

  const notify = (message) => {
    const fn = options.notify || globalThis.showToast;
    if (typeof fn === "function") fn(message);
    else console.warn(message);
  };

  const button = document.createElement("button");
  button.type = "button";
  button.className = "sync-badge kokoro-play";
  button.dataset.estado = "idle";
  const known = getKokoroAvailability();
  const paintIdle = () => {
    const offline = known && known.available === false;
    button.dataset.estado = offline ? "offline" : "idle";
    button.textContent = offline ? "🔇 Kokoro" : "🔊 Kokoro";
    button.title = offline
      ? `Voicebox local offline (${known.baseUrl || "http://127.0.0.1:17493"}). Clique para tentar de novo.`
      : "Ouvir esta resposta com Kokoro (Voicebox local)";
    button.disabled = false;
  };
  paintIdle();
  button.setAttribute("aria-label", "Ouvir esta resposta");
  if (known) {
    button.title = known.available === false
      ? `Voicebox local offline (${known.baseUrl || "http://127.0.0.1:17493"}). Clique para tentar de novo.`
      : "Ouvir esta resposta com Kokoro (Voicebox local)";
  }

  let active = null;
  const release = () => {
    stopPlayback(active);
    active = null;
  };

  button.addEventListener("click", async () => {
    if (button.dataset.estado === "tocando") {
      release();
      paintIdle();
      return;
    }
    button.disabled = true;
    button.dataset.estado = "carregando";
    button.textContent = "⏳ Kokoro...";
    let result = null;
    try {
      // Voicebox já sabidamente offline: não faz sentido pedir consentimento de download.
      const offline = getKokoroAvailability()?.available === false;
      const approved = offline || await authorizeKokoroOnce({
        storage: globalThis.localStorage,
        confirm: () => {
          const modal = options.confirm || globalThis.openModal;
          if (typeof modal !== "function") return Promise.resolve(false);
          return modal({
            title: "Ativar Kokoro",
            body: "A primeira síntese pode baixar o modelo Kokoro (~350 MB) no Voicebox local. Autoriza o download se necessário e a reprodução desta resposta?",
            okText: "Autorizar e ouvir",
          });
        },
      });
      if (!approved) {
        paintIdle();
        return;
      }
      result = await speakReply(text, options);
      if (result.mode === "browser") {
        notify(`Kokoro indisponível (${describeKokoroError(result.error)}) — li com a voz do navegador.`);
        button.dataset.estado = "tocando";
        button.textContent = "▶ Voz do navegador";
        button.disabled = false;
        active = { stop: () => result.voice.stop() };
        result.voice.utterance.addEventListener?.("end", () => { active = null; paintIdle(); }, { once: true });
        return;
      }
      active = result.playback;
      button.dataset.estado = "tocando";
      button.textContent = "▶ Kokoro tocando";
      button.disabled = false;
      result.playback.audio.addEventListener("ended", () => { release(); paintIdle(); }, { once: true });
    } catch (error) {
      release();
      paintIdle();
      const mensagem = describeKokoroError(error);
      if (typeof notify === "function") notify(`Kokoro indisponível: ${mensagem}`);
      else console.error("Kokoro indisponível:", mensagem);
      if (error?.code === "voicebox_offline" || error?.code === "voicebox_timeout") {
        button.dataset.estado = "offline";
        button.textContent = "🔇 Kokoro";
      }
    }
  });

  container.appendChild(button);

  if (!known && options.probeOnCreate !== false) {
    probeKokoro({ fetchImpl: options.statusFetchImpl }).then((status) => {
      if (!status || button.dataset.estado === "tocando") return;
      if (status.available === false) {
        button.dataset.estado = "offline";
        button.textContent = "🔇 Kokoro";
        button.title = `Voicebox local offline (${status.baseUrl || "http://127.0.0.1:17493"}). Clique para tentar de novo.`;
      }
    }).catch(() => { /* sonda é opcional */ });
  }

  return button;
}
