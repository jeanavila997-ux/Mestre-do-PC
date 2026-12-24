/**
 * APIs de IA (LLM) configuráveis na extensão.
 *
 * Cada provedor é um perfil independente:
 *  - tipo "openai": API compatível com OpenAI (OpenAI, Groq, OpenRouter, LM Studio,
 *    llama.cpp server…) — chamada direta do navegador com a chave do usuário.
 *  - tipo "ollama": usa o Ollama do launcher local (127.0.0.1) via token de extensão.
 *  - tipo "gemini": API do Google (generativelanguage.googleapis.com) com a API key do usuário.
 *
 * Chaves ficam somente em chrome.storage.local (neste perfil, sem sincronização).
 */

export const TIPOS = {
  openai: "OpenAI compatível (chat/completions)",
  ollama: "Ollama do launcher local",
  gemini: "Gemini (Google)",
};

/** Base URL padrão do provedor Gemini (caso o formulário venha sem uma). */
export const URL_BASE_GEMINI = "https://generativelanguage.googleapis.com/v1beta";

/** Sugestão de modelo por tipo (dica exibida na UI de provedores). */
export const MODELOS_SUGERIDOS = {
  gemini: "gemini-2.0-flash",
};

/**
 * Normaliza um provedor recebido do formulário (função pura, sem chrome.*).
 * Lança Erro com mensagem em pt-BR quando algo está inválido.
 */
export function normalizeProvider(raw) {
  const id = String(raw?.id || "").trim();
  const nome = String(raw?.nome || "").trim();
  const tipo = raw?.tipo === "ollama" ? "ollama" : raw?.tipo === "gemini" ? "gemini" : "openai";
  let baseUrl = String(raw?.baseUrl || "").trim().replace(/\/+$/, "");
  if (tipo === "gemini" && !baseUrl) baseUrl = URL_BASE_GEMINI;
  if (!nome) throw new Error("Dê um nome para a API (ex.: \"Groq\", \"OpenRouter\").");
  if (!baseUrl) throw new Error("Informe a Base URL da API.");
  if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `https://${baseUrl}`;
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("Base URL inválida.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Base URL precisa ser http(s).");
  }
  if (!url.hostname) throw new Error("Base URL inválida.");
  if (tipo === "openai" && url.protocol !== "https:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)) {
    throw new Error("APIs remotas precisam de HTTPS. Use http apenas em API local do PC.");
  }
  if (tipo === "gemini" && url.protocol !== "https:") {
    throw new Error("A API do Gemini (Google) precisa de HTTPS.");
  }
  const apiKey = String(raw?.apiKey || "").trim();
  if (tipo === "gemini" && !apiKey) {
    throw new Error("Informe a API key do Gemini (Google AI Studio).");
  }
  return {
    ...(id ? { id } : {}),
    nome,
    tipo,
    baseUrl: `${url.protocol}//${url.host}${url.pathname !== "/" ? url.pathname : ""}`,
    model: String(raw?.model || "").trim(),
    apiKey,
  };
}

/** Origem completa para permissões opcionais (chrome.permissions) a partir da Base URL. */
export function permissionOrigin(baseUrl) {
  try {
    const url = new URL(String(baseUrl));
    return `${url.protocol}//${url.host}/*`;
  } catch {
    return "";
  }
}

/**
 * Store de provedores em chrome.storage.local. O storage é injetável
 * (facilita testes puros sem o navegador).
 */
export class ProviderStore {
  constructor(storage) {
    this.storage = storage || (globalThis.chrome?.storage?.local);
    if (!this.storage) throw new Error("chrome.storage.local indisponível.");
  }

  async load() {
    const { llmProviders = [], activeProviderId = "" } = await this.storage.get(["llmProviders", "activeProviderId"]);
    return { providers: llmProviders, activeId: activeProviderId };
  }

  async persist(providers, activeId) {
    await this.storage.set({ llmProviders: providers, activeProviderId: activeId || "" });
  }

  async list() {
    return (await this.load()).providers;
  }

  async getActive() {
    const { providers, activeId } = await this.load();
    return providers.find((p) => p.id === activeId) || null;
  }

  async setActive(id) {
    const { providers } = await this.load();
    if (!providers.some((p) => p.id === id)) throw new Error("Provedor não encontrado.");
    await this.persist(providers, id);
  }

  async save(proveedor, { ativar = false } = {}) {
    const p = proveedor.id ? proveedor : normalizeProvider(proveedor);
    if (!p.id) p.id = globalThis.crypto?.randomUUID?.() || `prov-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
    const { providers, activeId } = await this.load();
    const idx = providers.findIndex((x) => x.id === p.id);
    if (idx >= 0) {
      // Edição sem chave digitada: preserva a que já estava salva.
      if (!p.apiKey) p.apiKey = providers[idx].apiKey || "";
      providers[idx] = p;
    } else providers.push(p);
    const nextActive = (ativar || !activeId) ? p.id : activeId;
    await this.persist(providers, nextActive);
    return { providers, activeId: nextActive, provider: p };
  }

  async remove(id) {
    const { providers, activeId } = await this.load();
    const rest = providers.filter((p) => p.id !== id);
    await this.persist(rest, activeId === id ? "" : activeId);
    return { providers: rest };
  }
}

/**
 * Traduz messages [{role, content}] do chat para o formato do Gemini:
 * user/assistant -> contents (role "user"/"model", parts [{text}]);
 * mensagens "system" viram systemInstruction.parts (uma part por mensagem).
 * Usada pelo chatCompletion e pelo streaming em mestre-api.js.
 */
export function paraContentsGemini(messages) {
  const contents = [];
  const sistema = [];
  for (const m of Array.isArray(messages) ? messages : []) {
    const texto = String(m?.content ?? "");
    if (!texto) continue;
    if (String(m?.role || "") === "system") {
      sistema.push(texto);
      continue;
    }
    contents.push({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: texto }] });
  }
  return {
    contents,
    ...(sistema.length ? { systemInstruction: { parts: sistema.map((text) => ({ text })) } } : {}),
  };
}

/** Mensagem de erro HTTP sem expor a API key (a API pode ecoar o header no texto). */
function mensagemDeErro(provider, res, data) {
  const msg = data?.error?.message || data?.error || `HTTP ${res.status}`;
  const cru = typeof msg === "string" ? msg : JSON.stringify(msg);
  const chave = String(provider?.apiKey || "");
  return chave && chave.length > 4 && cru.includes(chave) ? cru.split(chave).join("***") : cru;
}

/** Chat completion na API do Gemini (generateContent). */
async function chatGemini(provider, { messages, model, maxTokens, temperature }, fetchFn) {
  const modelo = provider.model || model || MODELOS_SUGERIDOS.gemini;
  const url = `${String(provider.baseUrl).replace(/\/+$/, "")}/models/${encodeURIComponent(modelo)}:generateContent`;
  const headers = { "Content-Type": "application/json", "x-goog-api-key": provider.apiKey };
  const { contents, systemInstruction } = paraContentsGemini(messages);
  const generationConfig = {};
  if (temperature != null) generationConfig.temperature = temperature;
  if (maxTokens) generationConfig.maxOutputTokens = maxTokens;
  const body = {
    contents,
    ...(systemInstruction ? { systemInstruction } : {}),
    ...(Object.keys(generationConfig).length ? { generationConfig } : {}),
  };
  let res;
  try {
    res = await fetchFn(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
  } catch (err) {
    throw new Error(`Falha ao falar com ${provider.nome}: ${err.message}`);
  }
  let data = {};
  try { data = await res.json(); } catch { /* corpo não-JSON */ }
  if (!res.ok) throw new Error(`${provider.nome}: ${mensagemDeErro(provider, res, data)}`);
  const partes = data?.candidates?.[0]?.content?.parts;
  const texto = Array.isArray(partes) ? partes.map((p) => p?.text || "").join("") : "";
  return texto || "Resposta recebida, sem texto.";
}

/**
 * Chat completion (OpenAI compatível ou Gemini). fetchFn injetável para testes.
 * Devolve o texto da resposta.
 */
export async function chatCompletion(provider, { messages, model, maxTokens, temperature } = {}, fetchFn = fetch) {
  if (provider?.tipo === "gemini") return chatGemini(provider, { messages, model, maxTokens, temperature }, fetchFn);
  const url = `${String(provider.baseUrl).replace(/\/+$/, "")}/chat/completions`;
  const headers = { "Content-Type": "application/json" };
  if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
  const body = {
    model: provider.model || model || "",
    messages,
    stream: false,
  };
  if (maxTokens) body.max_tokens = maxTokens;
  if (temperature != null) body.temperature = temperature;
  let res;
  try {
    res = await fetchFn(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
  } catch (err) {
    throw new Error(`Falha ao falar com ${provider.nome}: ${err.message}`);
  }
  let data = {};
  try { data = await res.json(); } catch { /* corpo não-JSON */ }
  if (!res.ok) throw new Error(`${provider.nome}: ${mensagemDeErro(provider, res, data)}`);
  return data?.choices?.[0]?.message?.content || "Resposta recebida, sem texto.";
}

/**
 * Pede a permissão opcional do host da API (precisa de gesto do usuário).
 * Devolve true se a permissão já estava concedida ou foi aceita agora.
 */
export async function requestHostPermission(baseUrl) {
  const origin = permissionOrigin(baseUrl);
  if (!origin || !globalThis.chrome?.permissions) return true;
  const granted = await chrome.permissions.contains({ origins: [origin] });
  if (granted) return true;
  try {
    return await chrome.permissions.request({ origins: [origin] });
  } catch {
    return false;
  }
}
