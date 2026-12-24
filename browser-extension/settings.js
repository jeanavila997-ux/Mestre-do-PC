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
  // Subpasta de Downloads onde os downloads da extensão (.md, .txt, .csv…)
  // são gravados (ex.: "mestre-do-pc"). Vazio = pasta padrão do navegador.
  downloadFolder: "",
};

/**
 * Chaves que o launcher mantém em data/chrome-settings-backup.json. Quando o
 * Chrome esvazia o chrome.storage.local do perfil (reset, reinstalação,
 * limpeza), a extensão recupera daqui em vez de perder as credenciais.
 */
const CHAVES_COFRE = ["extensionToken", "virustotalApiKey"];

export async function getSettings() {
  const keys = Object.keys(DEFAULTS);
  const [local, legacy] = await Promise.all([
    chrome.storage.local.get(keys), chrome.storage.sync.get(keys),
  ]);
  const settings = { ...DEFAULTS, ...legacy, ...local };
  // Recupera credenciais sumidas do cofre do launcher. O cofre não exige o
  // token, porque restaurar o token é justamente o caso de uso.
  const faltando = CHAVES_COFRE.filter((chave) => !settings[chave]);
  if (faltando.length) {
    try {
      const base = localBaseUrl(settings.launcherUrl || DEFAULTS.launcherUrl);
      const res = await fetchLocal(base + "/chrome-options-vault", {}, 5000);
      if (res.ok) {
        const cofre = (await res.json()).settings || {};
        const recuperado = {};
        for (const chave of faltando) {
          if (typeof cofre[chave] === "string" && cofre[chave]) {
            recuperado[chave] = cofre[chave];
            settings[chave] = cofre[chave];
          }
        }
        if (Object.keys(recuperado).length) await chrome.storage.local.set(recuperado);
      }
    } catch { /* launcher offline ou URL inválida: segue com o que há */ }
  }
  if (Object.keys(legacy).length) {
    // Remove a copia sincronizada somente depois de preservar os dados locais.
    await chrome.storage.local.set(settings);
    await chrome.storage.sync.remove(Object.keys(legacy));
  }
  return settings;
}

/**
 * Espelha as configurações no cofre do launcher. Falha não é fatal: o token
 * tem ainda o fallback "token-launcher" no GET do cofre.
 * @returns {Promise<boolean>} true quando o launcher confirmou o backup.
 */
export async function salvarNoCofre(settings) {
  try {
    const base = localBaseUrl(settings.launcherUrl || DEFAULTS.launcherUrl);
    const res = await fetchLocal(base + "/chrome-options-vault", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    }, 5000);
    return res.ok;
  } catch {
    return false;
  }
}

function localUrl(value, { allowSearch = false } = {}) {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password || (!allowSearch && url.search) || url.hash) {
    throw new Error("Use HTTP em 127.0.0.1, sem credenciais, consulta ou fragmento.");
  }
  return url;
}

export function localBaseUrl(value) {
  const url = localUrl(value, { allowSearch: false });
  if (url.pathname !== "/") throw new Error("Informe somente a origem local, sem caminho.");
  return url.origin;
}

export async function fetchLocal(value, options = {}, timeoutMs = 8000) {
  // A origem vem das configurações (validada em localBaseUrl); os caminhos e a
  // query (ex.: /run-status?id=, /api/web-search?q=) são construídos pelo app.
  const url = localUrl(value, { allowSearch: true });
  // Sinal externo (AbortSignal.any de quem chamou) tem prioridade; sem ele,
  // vale o timeout local.
  return fetch(url.href, { ...options, redirect: "error", signal: options.signal ?? AbortSignal.timeout(timeoutMs) });
}
