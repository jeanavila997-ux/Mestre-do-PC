/**
 * Chamadas ao launcher local do Mestre (127.0.0.1:7777) com o token da extensão.
 * Só operações cadastradas na allowlist (POST /run com id), nunca comando livre.
 */
import { getSettings, fetchLocal } from "./settings.js";
import { ProviderStore, chatCompletion, requestHostPermission, paraContentsGemini, MODELOS_SUGERIDOS } from "./llm-providers.js";
import { separarLinhas, deltaDoStream, deltaDoGemini } from "./chat-core.js";
import { criarEntradaAtividade, enfileirarAtividade, esvaziarFilaAtividade } from "./activity.js";
function headers(settings) {
  return {
    "Content-Type": "application/json",
    "X-Mestre-Client": "browser-extension",
    "X-Mestre-Extension-Token": settings.extensionToken,
  };
}

const ERRO_401 = "Token de extensão inválido ou expirado — revalide no painel (MESTRE_EXTENSION_TOKEN).";

export async function runOperation(id, params) {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const res = await fetchLocal(settings.launcherUrl + "/run", {
    method: "POST",
    headers: headers(settings),
    body: JSON.stringify(params ? { id, params } : { id }),
  });
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok || !data.accepted) throw new Error(res.status === 401 ? ERRO_401 : (data.output || `Erro ${res.status}`));
  return data;
}

export async function getRunStatus(jobId) {
  const settings = await getSettings();
  const res = await fetchLocal(settings.launcherUrl + "/run-status?id=" + encodeURIComponent(jobId), {
    headers: headers(settings),
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

/** Espera o job terminar (até timeoutMs) e devolve { state, output, success }. */
export async function waitForJob(jobId, { timeoutMs = 120000, intervalMs = 1500, onUpdate } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const st = await getRunStatus(jobId);
    onUpdate?.(st);
    if (st.state && st.state !== "running") return st;
    if (Date.now() > deadline) return { ...st, state: "still_running" };
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

export async function launcherOnline() {
  try {
    const settings = await getSettings();
    const res = await fetchLocal(settings.launcherUrl + "/ping", {}, 2500);
    return res.ok;
  } catch {
    return false;
  }
}

/** Conversa multi-turno: usa o provedor escolhido (ou o ativo) e, sem provedor
 *  remoto, o Ollama do launcher. Recebe o histórico já normalizado.
 *  Devolve o texto da resposta. */
/** Provedor escolhido (por id) ou o ativo; null = Ollama do launcher. */
async function resolverProvedor(providerId) {
  try {
    const store = new ProviderStore();
    return providerId ? (await store.list()).find((p) => p.id === providerId) || null : await store.getActive();
  } catch (err) {
    if (!String(err?.message || "").startsWith("chrome.storage")) throw err;
    return null;
  }
}

/** Sinal de aborto que também estoura no timeout. */
function sinalComTimeout(signal, ms) {
  const timeout = AbortSignal.timeout(ms);
  if (!signal) return timeout;
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
}

/** Lê o corpo em streaming e chama onDelta a cada pedaço de texto. */
async function consumirStream(res, formato, onDelta, rotulo = "IA") {
  if (!res.ok) {
    let corpo = "";
    try { corpo = (await res.text()).slice(0, 300); } catch { /* sem corpo */ }
    throw new Error(rotulo + ": " + (corpo || "HTTP " + res.status));
  }
  if (!res.body?.getReader) return null; // sem leitura incremental: usa o fallback
  const leitor = res.body.getReader();
  const decodificador = new TextDecoder();
  let resto = "";
  let texto = "";
  const processar = (linhas) => {
    for (const linha of linhas) {
      // "gemini" = SSE próprio (data: {candidates}); openai/ollama como antes.
      const delta = formato === "gemini" ? deltaDoGemini(linha) : deltaDoStream(linha, formato);
      if (!delta) continue;
      texto += delta;
      onDelta?.(delta);
    }
  };
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    const partes = separarLinhas(resto, decodificador.decode(value, { stream: true }));
    resto = partes.resto;
    processar(partes.linhas);
  }
  const final = separarLinhas(resto, "\n");
  processar(final.linhas);
  return texto;
}

export async function chatWithAI(mensagens, { model, providerId, options, localOnly = false } = {}) {
  const lista = Array.isArray(mensagens) ? mensagens : [];
  if (!lista.length) throw new Error("Nada para enviar à IA.");
  const settings = await getSettings();
  const ativo = localOnly ? null : await resolverProvedor(providerId);
  // chatCompletion despacha por tipo: openai-compatível e Gemini (Google).
  if (ativo && (ativo.tipo === "openai" || ativo.tipo === "gemini")) {
    if (!await requestHostPermission(ativo.baseUrl)) {
      throw new Error(`Permissão para falar com ${ativo.nome} não foi concedida.`);
    }
    return chatCompletion(ativo, { messages: lista });
  }
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const modelo = (ativo && ativo.model) || model || settings.analysisModel || "qwen2.5-coder:3b-instruct";
  const res = await fetchLocal(settings.launcherUrl + "/ollama/chat", {
    method: "POST",
    headers: headers(settings),
    body: JSON.stringify({ model: modelo, messages: lista, stream: false, keep_alive: "5m", ...(options ? { options } : {}) }),
  }, 180000);
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio ou não-JSON */ }
  if (!res.ok) {
    if (res.status === 401) throw new Error(ERRO_401);
    const erro = data?.error || data?.message || `HTTP ${res.status}`;
    const texto = typeof erro === "string" ? erro.slice(0, 300) : `HTTP ${res.status}`;
    // Modelo de completion (ex.: tev1) não atende /chat: orienta a troca.
    throw new Error(/does not support chat/i.test(texto)
      ? `${texto} — escolha um modelo de chat no campo Modelo (ex.: qwen2.5-coder:3b-instruct).`
      : texto);
  }
  return data.message?.content || "Resposta recebida, sem texto.";
}

/**
 * Igual a chatWithAI, mas em streaming: chama onDelta(texto) a cada pedaço.
 * Devolve o texto completo. Abortável por signal (botão Parar).
 * Se o corpo não puder ser lido em partes, cai para a chamada não-streaming.
 */
export async function chatWithAIStream(mensagens, { model, providerId, onDelta, signal } = {}) {
  const lista = Array.isArray(mensagens) ? mensagens : [];
  if (!lista.length) throw new Error("Nada para enviar à IA.");
  const settings = await getSettings();
  const ativo = await resolverProvedor(providerId);

  if (ativo && ativo.tipo === "gemini") {
    if (!await requestHostPermission(ativo.baseUrl)) {
      throw new Error(`Permissão para falar com ${ativo.nome} não foi concedida.`);
    }
    const base = String(ativo.baseUrl).replace(/\/+$/, "");
    const modelo = ativo.model || model || MODELOS_SUGERIDOS.gemini;
    const { contents, systemInstruction } = paraContentsGemini(lista);
    const res = await fetch(`${base}/models/${encodeURIComponent(modelo)}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": ativo.apiKey },
      body: JSON.stringify({ contents, ...(systemInstruction ? { systemInstruction } : {}) }),
      signal: sinalComTimeout(signal, 180000),
      redirect: "error",
    }).catch((err) => { throw new Error(`Falha ao falar com ${ativo.nome}: ${err.message}`); });
    const texto = await consumirStream(res, "gemini", onDelta, ativo.nome);
    if (texto === null) return chatWithAI(lista, { model, providerId });
    return texto || "Resposta recebida, sem texto.";
  }

  if (ativo && ativo.tipo === "openai") {
    if (!await requestHostPermission(ativo.baseUrl)) {
      throw new Error(`Permissão para falar com ${ativo.nome} não foi concedida.`);
    }
    const url = `${String(ativo.baseUrl).replace(/\/+$/, "")}/chat/completions`;
    const headers = { "Content-Type": "application/json" };
    if (ativo.apiKey) headers.Authorization = `Bearer ${ativo.apiKey}`;
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ model: ativo.model || model || "", messages: lista, stream: true }),
      signal: sinalComTimeout(signal, 180000),
      redirect: "error",
    }).catch((err) => { throw new Error(`Falha ao falar com ${ativo.nome}: ${err.message}`); });
    const texto = await consumirStream(res, "sse", onDelta, ativo.nome);
    if (texto === null) return chatWithAI(lista, { model, providerId });
    return texto || "Resposta recebida, sem texto.";
  }

  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const modelo = (ativo && ativo.model) || model || settings.analysisModel || "qwen2.5-coder:3b-instruct";
  // fetchLocal valida a origem (só http://127.0.0.1) igual ao resto da API.
  const res = await fetchLocal(settings.launcherUrl + "/ollama/chat", {
    method: "POST",
    headers: headers(settings),
    body: JSON.stringify({ model: modelo, messages: lista, stream: true, keep_alive: "5m" }),
    signal: sinalComTimeout(signal, 240000),
  }, 240000).catch((err) => {
    if (err?.name === "AbortError") throw err;
    throw new Error("Launcher indisponível: " + err.message);
  });
  const texto = await consumirStream(res, "ndjson", onDelta, "Ollama");
  if (texto === null) return chatWithAI(lista, { model, providerId });
  return texto || "Resposta recebida, sem texto.";
}

/** Mesmo fluxo do "Enviar página para IA": exige consentimento e token.
 *  O modelo vem das configurações (lista obtida do /ollama/tags nas opções). */
export async function askMestreAI(prompt) {
  const settings = await getSettings();
  if (settings.allowPageAnalysis !== true) throw new Error("Autorize o envio de titulo, URL e selecao para IA nas configuracoes.");
  return chatWithAI([{ role: "user", content: prompt }], { model: settings.analysisModel });
}

/** Busca na web pelo launcher (DuckDuckGo/Brave do backend), com o token da extensão. */
export async function searchWeb(query, maxResults = 5) {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const termo = String(query || "").trim();
  if (!termo) throw new Error("Digite o que deseja pesquisar.");
  const alvo = Math.min(10, Math.max(1, Number(maxResults) || 5));
  const url = `${settings.launcherUrl}/api/web-search?q=${encodeURIComponent(termo)}&max_results=${alvo}`;
  const res = await fetchLocal(url, { headers: headers(settings) }, 30000);
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.results || [];
}

/* ---------- Extensão: estado, log, instalação, agentes/apps, nuvem ---------- */

async function chamarLauncher(path, { method = "GET", body, timeoutMs = 15000 } = {}) {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const options = { method, headers: headers(settings) };
  if (body !== undefined) options.body = JSON.stringify(body);
  const res = await fetchLocal(settings.launcherUrl + path, options, timeoutMs);
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok || data.success === false) {
    throw new Error(res.status === 401 ? ERRO_401 : (data.error || data.output || data.message || `HTTP ${res.status}`));
  }
  return data;
}

/** Estado agregado do launcher, modelos, agentes, provedores e memória. */
export async function getExtensionState({ refresh = false } = {}) {
  return chamarLauncher("/extension/state" + (refresh ? "?refresh=1" : ""), { timeoutMs: 45000 });
}

async function postarAtividade(entrada) {
  const settings = await getSettings();
  if (!settings.extensionToken) return false;
  const res = await fetchLocal(settings.launcherUrl + "/activity", {
    method: "POST",
    headers: headers(settings),
    body: JSON.stringify(entrada),
  }, 8000);
  return res.ok;
}

/** Registra atividade; se o launcher falhar, guarda na fila offline. */
export async function logActivity(entrada = {}) {
  const item = criarEntradaAtividade(entrada);
  let enviada = false;
  try { enviada = await postarAtividade(item); } catch { enviada = false; }
  if (!enviada) await enfileirarAtividade(item);
  return { entrada: item, enviada };
}

/** Reenvia a fila offline de atividade (chame ao abrir o painel/setup). */
export async function flushActivityQueue() {
  return esvaziarFilaAtividade(async (entrada) => {
    try { return await postarAtividade(entrada); } catch { return false; }
  });
}

/** Consulta o log unificado no desktop. */
export async function getActivity({ since = "", limit = 100, source = "", action = "" } = {}) {
  const qs = new URLSearchParams();
  if (since) qs.set("since", since);
  if (limit) qs.set("limit", String(limit));
  if (source) qs.set("source", source);
  if (action) qs.set("action", action);
  const sufixo = qs.toString() ? "?" + qs.toString() : "";
  return chamarLauncher("/activity" + sufixo, { timeoutMs: 12000 });
}

/** Instala/repara o app desktop ou cria atalhos (sempre via janela UAC). */
export async function installApp(mode = "install") {
  const data = await chamarLauncher("/app/install", { method: "POST", body: { mode }, timeoutMs: 15000 });
  logActivity({ action: "app_install", target: mode, status: "uac_requested", jobId: data.jobId });
  return data;
}

/** Abre terminal de administrador (pwsh ou agente CLI do catálogo), via UAC. */
export async function openAdminTerminal(agent = "pwsh") {
  const data = await chamarLauncher("/terminal/admin", { method: "POST", body: { agent }, timeoutMs: 15000 });
  logActivity({ action: "terminal_admin", target: agent, status: "uac_requested", jobId: data.jobId });
  return data;
}

/** Abre um agente CLI no terminal (rota existente /open-terminal). */
export async function openCliAgent(agent = "pwsh") {
  const data = await chamarLauncher("/open-terminal", { method: "POST", body: { agent }, timeoutMs: 20000 });
  logActivity({ action: "agent_open", target: agent, status: "ok" });
  return data;
}

/** Abre o instalador oficial de um agente CLI (catálogo scripts/cli-agents.ps1). */
export async function installCliAgent(id) {
  const data = await chamarLauncher("/cli-agents/install", { method: "POST", body: { id }, timeoutMs: 30000 });
  logActivity({ action: "agent_install", target: id, status: "ok" });
  return data;
}

export async function listDesktopApps() {
  return chamarLauncher("/desktop-apps");
}

export async function openDesktopApp(id) {
  const data = await chamarLauncher("/desktop-apps/open", { method: "POST", body: { id } });
  logActivity({ action: "desktop_app_open", target: id, status: "ok" });
  return data;
}

export async function installDesktopApp(id) {
  const data = await chamarLauncher("/desktop-apps/install", { method: "POST", body: { id }, timeoutMs: 15000 });
  logActivity({ action: "desktop_app_install", target: id, status: "uac_requested", jobId: data.jobId });
  return data;
}

/** Baixa um modelo local do catálogo permitido (POST /ollama/pull). */
export async function pullLocalModel(model, { onProgress } = {}) {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const inicio = Date.now();
  const res = await fetchLocal(settings.launcherUrl + "/ollama/pull", {
    method: "POST",
    headers: headers(settings),
    body: JSON.stringify({ model }),
  }, 1800000);
  if (!res.ok) {
    let data = {};
    try { data = await res.json(); } catch { /* sem corpo */ }
    throw new Error(res.status === 401 ? ERRO_401 : (data.error || `HTTP ${res.status}`));
  }
  const texto = await res.text();
  let ultimo = null;
  for (const linha of texto.split(/\r?\n/)) {
    if (!linha.trim()) continue;
    try {
      const evento = JSON.parse(linha);
      if (evento.error) throw new Error(String(evento.error));
      ultimo = evento;
      onProgress?.(evento);
    } catch (erro) {
      if (erro instanceof Error && !/JSON|Unexpected|in JSON/i.test(erro.message)) throw erro;
    }
  }
  logActivity({ action: "model_pull", target: model, status: "ok", durationMs: Date.now() - inicio });
  return { ok: true, model, ultimo };
}

/** Chat por um provedor configurado no desktop (chaves nunca saem de lá). */
export async function providerChat(messages, { provider, model, memory } = {}) {
  const data = await chamarLauncher("/providers/chat", {
    method: "POST",
    body: {
      messages,
      ...(provider ? { provider } : {}),
      ...(model ? { model } : {}),
      ...(memory === false ? { memory: false } : {}),
    },
    timeoutMs: 180000,
  });
  return data;
}

/* ---------- Sincronização de memória (desktop = fonte da verdade) ---------- */

export async function getMemoriesSync({ since = "", limit = 200 } = {}) {
  const qs = new URLSearchParams({ scope: "shared", limit: String(limit) });
  if (since) qs.set("since", since);
  return chamarLauncher("/memories/sync?" + qs.toString(), { timeoutMs: 20000 });
}

export async function syncMemories({ since = "", memories = [], limit = 200 } = {}) {
  return chamarLauncher("/memories/sync", {
    method: "POST",
    body: { scope: "shared", since, limit, memories, source: "browser-extension" },
    timeoutMs: 30000,
  });
}

/* ---------- Habilidades no Mestre (acervo do agente local) ---------- */

/**
 * Salva habilidades geradas da página no acervo do Mestre (v10/data/skills),
 * onde o agente local e o painel podem ler. Só conteúdo: nada executa.
 */
export async function saveSkillsMestre(habilidades, { tipo = "" } = {}) {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const res = await fetchLocal(settings.launcherUrl + "/skills/salvar", {
    method: "POST",
    headers: headers(settings),
    body: JSON.stringify({ habilidades, tipo: String(tipo || "").slice(0, 20) }),
  }, 15000);
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/** Lista o acervo de habilidades guardado no Mestre. */
export async function listSkillsMestre() {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const res = await fetchLocal(settings.launcherUrl + "/skills", { headers: headers(settings) }, 8000);
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/**
 * Persiste um fato consolidado como MEMÓRIA no arquivo do Mestre
 * (v10/data, gestão de memórias: POST /memories/create).
 */
export async function salvarMemoriaMestre(conteudo) {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const res = await fetchLocal(settings.launcherUrl + "/memories/create", {
    method: "POST",
    headers: headers(settings),
    body: JSON.stringify({ content: String(conteudo || "").slice(0, 1000) }),
  }, 12000);
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/* ---------- Modelo de decisão e embeddings (memória) ---------- */

/** Chamada curta ao modelo de decisão (JSON estrito). Vazio = usa o modelo de análise. */
export async function decidirComIA(prompt, { model } = {}) {
  const settings = await getSettings();
  return chatWithAI([{ role: "user", content: prompt }], {
    model: model || settings.decisionModel || settings.analysisModel,
  });
}

/**
 * Vetores de embedding (memória) pelo modelo local via launcher /api/embed.
 * Padrão: nomic-embed-text (configurável nas opções). Devolve um vetor por
 * texto, na mesma ordem; falha se o Ollama não responder.
 */
export async function embedTextos(textos, { model } = {}) {
  const settings = await getSettings();
  if (!settings.extensionToken) throw new Error("Configure o token de extensão nas opções.");
  const lista = (Array.isArray(textos) ? textos : [textos])
    .map((t) => String(t || "").slice(0, 4000))
    .filter((t) => t.trim());
  if (!lista.length) return [];
  const res = await fetchLocal(settings.launcherUrl + "/api/embed", {
    method: "POST",
    headers: headers(settings),
    body: JSON.stringify({ model: model || settings.embeddingModel || "nomic-embed-text", input: lista }),
  }, 30000);
  let data = {};
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  const vetores = Array.isArray(data.embeddings) ? data.embeddings
    : Array.isArray(data.embedding) ? [data.embedding] : [];
  if (vetores.length !== lista.length) throw new Error("Ollama não devolveu um vetor por texto (confira o modelo de embeddings).");
  return vetores;
}

/* ---------- VirusTotal ---------- */

const VT_BASE = "https://www.virustotal.com/api/v3";

/**
 * Consulta um URL no VirusTotal usando a chave do usuário (salva só no perfil
 * do navegador). A chave nunca vai para o launcher nem para outros domínios.
 */
export async function virusTotalUrl(url, { apiKey } = {}) {
  const { isAnalyzableUrl, vtUrlId } = await import("./tools-core.js");
  if (!isAnalyzableUrl(url)) throw new Error("Informe um link http(s) válido para analisar.");
  const chave = String(apiKey || "").trim();
  if (!chave) throw new Error("Cole sua chave de API do VirusTotal nas opções da extensão.");
  const id = vtUrlId(String(url).trim());
  const res = await fetch(`${VT_BASE}/urls/${encodeURIComponent(id)}`, {
    headers: { "x-apikey": chave },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 404) {
    return { found: false, message: "O VirusTotal ainda não tem análise deste link. Envie a URL para análise no site do VirusTotal." };
  }
  let data = {};
  try { data = await res.json(); } catch { /* corpo inválido */ }
  if (!res.ok) {
    const erro = data?.error?.message || data?.error?.code || `HTTP ${res.status}`;
    const msg = String(erro);
    if (res.status === 401) throw new Error("Chave do VirusTotal inválida ou expirada.");
    if (res.status === 429) throw new Error("Cota do VirusTotal excedida. Tente de novo em alguns minutos.");
    throw new Error(`VirusTotal: ${msg}`);
  }
  const attrs = data?.data?.attributes || {};
  const { vtVerdict, vtDetections, vtGuiUrl } = await import("./tools-core.js");
  return {
    found: true,
    url: String(url),
    ...vtVerdict(attrs),
    detections: vtDetections(attrs.last_analysis_results || {}),
    guiUrl: vtGuiUrl(String(url)),
  };
}
