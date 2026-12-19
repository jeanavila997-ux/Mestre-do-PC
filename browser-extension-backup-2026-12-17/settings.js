export const DEFAULTS = {
  launcherUrl: "http://127.0.0.1:7777",
  extensionToken: "",
  allowPageAnalysis: false,
  skillsAutoSave: false,
  usarDecisaoAuto: true,
  decisionModel: "",
  embeddingModel: "nomic-embed-text",
  memoriaAutoConsolidar: true,
  analysisModel: "qwen2.5-coder:3b-instruct",
  virustotalApiKey: "",
};

export async function getSettings() {
  const keys = Object.keys(DEFAULTS);
  const [local, legacy] = await Promise.all([
    chrome.storage.local.get(keys), chrome.storage.sync.get(keys),
  ]);
  const settings = { ...DEFAULTS, ...legacy, ...local };
  if (Object.keys(legacy).length) {
    // Remove a copia sincronizada somente depois de preservar os dados locais.
    await chrome.storage.local.set(settings);
    await chrome.storage.sync.remove(Object.keys(legacy));
  }
  return settings;
}

function localUrl(value, { allowSearch = false } = {}) {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password || (!allowSearch && url.search) || url.hash) {
    throw new Error("Use HTTP em 127.0.0.1, sem credenciais, consulta ou fragmento.");
  }
  return url;
}

export function localBaseUrl(value) {
  const url = localUrl(value);
  if (url.pathname !== "/") throw new Error("Informe somente a origem local, sem caminho.");
  return url.origin;
}

export async function fetchLocal(value, options = {}, timeoutMs = 8000) {
  // A origem vem das configurações (validada em localBaseUrl); os caminhos e a
  // query (ex.: /run-status?id=, /api/web-search?q=) são construídos pelo app.
  const url = localUrl(value, { allowSearch: true });
  return fetch(url.href, { ...options, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
}
