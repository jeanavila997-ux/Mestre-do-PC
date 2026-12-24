/**
 * Options page script for Mestre do PC browser extension.
 */

import { DEFAULTS, getSettings, salvarNoCofre, localBaseUrl, fetchLocal } from "./settings.js";
import { ProviderStore, normalizeProvider, chatCompletion, requestHostPermission, TIPOS } from "./llm-providers.js";

function showError(error) {
  const status = document.getElementById("status");
  status.textContent = error.message;
  status.style.color = "#f85149";
  status.focus();
}

async function load() {
  const settings = await getSettings();
  document.getElementById("launcherUrl").value = settings.launcherUrl;
  document.getElementById("extensionToken").value = settings.extensionToken;
  document.getElementById("analysisModel").value = settings.analysisModel || DEFAULTS.analysisModel;
  document.getElementById("allowPageAnalysis").checked = settings.allowPageAnalysis === true;
  document.getElementById("skillsAutoSave").checked = settings.skillsAutoSave === true;
  document.getElementById("usarDecisaoAuto").checked = settings.usarDecisaoAuto !== false;
  document.getElementById("decisionModel").value = settings.decisionModel || "";
  document.getElementById("embeddingModel").value = settings.embeddingModel || DEFAULTS.embeddingModel;
  document.getElementById("memoriaAutoConsolidar").checked = settings.memoriaAutoConsolidar !== false;
  document.getElementById("virustotalApiKey").value = settings.virustotalApiKey || "";
  document.getElementById("downloadFolder").value = settings.downloadFolder || "";
}

async function save() {
  const settings = {
    launcherUrl: localBaseUrl(document.getElementById("launcherUrl").value.trim() || DEFAULTS.launcherUrl),
    extensionToken: document.getElementById("extensionToken").value.trim(),
    analysisModel: document.getElementById("analysisModel").value.trim().replace(/\s+/g, "") || DEFAULTS.analysisModel,
    allowPageAnalysis: document.getElementById("allowPageAnalysis").checked,
    skillsAutoSave: document.getElementById("skillsAutoSave").checked,
    usarDecisaoAuto: document.getElementById("usarDecisaoAuto").checked,
    decisionModel: document.getElementById("decisionModel").value.trim(),
    embeddingModel: document.getElementById("embeddingModel").value.trim() || DEFAULTS.embeddingModel,
    memoriaAutoConsolidar: document.getElementById("memoriaAutoConsolidar").checked,
    virustotalApiKey: document.getElementById("virustotalApiKey").value.trim(),
    downloadFolder: document.getElementById("downloadFolder").value.trim(),
  };
  const origins = [settings.launcherUrl + "/*"];
  if (!await chrome.permissions.request({ origins })) {
    throw new Error("Acesso ao app local nao autorizado. Configuracoes nao foram alteradas.");
  }
  await chrome.storage.local.set(settings);
  await chrome.storage.sync.remove(Object.keys(DEFAULTS));
  // Limpa legado da integração com Chat Hub (removida na v1.4.0: só mostrava status).
  await chrome.storage.local.remove(["chathubUrl", "chathubEnabled"]);
  // Espelha no cofre do launcher: recuperação automática quando o Chrome
  // apagar o chrome.storage.local deste perfil.
  salvarNoCofre(settings).then((cofreOk) => {
    const status = document.getElementById("status");
    if (!cofreOk) {
      status.textContent = "⚠️ Configurações salvas, mas o cofre do app não confirmou.";
      status.style.color = "#f0ad4e";
      setTimeout(() => { status.textContent = ""; }, 5000);
    }
  }).catch(() => { /* cofre indisponível: o GET tem fallback do token atual */ });
  const status = document.getElementById("status");
  status.textContent = "✅ Configurações salvas.";
  status.style.color = "#00ff88";
  setTimeout(() => { status.textContent = ""; }, 3000);
}

/** Preenche o datalist com os modelos do launcher (/ollama/tags). */
async function carregarModelos() {
  const base = localBaseUrl(document.getElementById("launcherUrl").value.trim() || DEFAULTS.launcherUrl);
  const origins = [base + "/*"];
  const tem = await chrome.permissions.contains({ origins });
  if (!tem && !await chrome.permissions.request({ origins })) {
    throw new Error("Acesso ao app local nao autorizado.");
  }
  const res = await fetchLocal(base + "/ollama/tags", {}, 6000);
  if (!res.ok) throw new Error("HTTP " + res.status + " ao consultar " + base + "/ollama/tags");
  const data = await res.json();
  const modelos = (data.models || []).map((m) => m.name || m.model).filter(Boolean);
  const lista = document.getElementById("listaModelos");
  lista.replaceChildren(...modelos.map((name) => new Option(name)));
  const status = document.getElementById("status");
  status.textContent = modelos.length
    ? `✅ ${modelos.length} modelo(s) carregado(s) — clique no campo para escolher.`
    : "⚠️ O launcher respondeu, mas o Ollama não tem modelos instalados.";
  status.style.color = modelos.length ? "#00ff88" : "#f0ad4e";
  setTimeout(() => { status.textContent = ""; }, 5000);
}

document.addEventListener("DOMContentLoaded", () => { load().catch(showError); initProviders().catch((e) => provStatus(e.message, true)); });
document.getElementById("save").addEventListener("click", () => save().catch(showError));
document.getElementById("btnCarregarModelos").addEventListener("click", () => carregarModelos().catch(showError));

/* ---------- APIs de IA (LLMs) ---------- */

let editingProviderId = "";
const provStatusBox = () => document.getElementById("provStatus");

function provStatus(msg, erro = false) {
  const el = provStatusBox();
  el.textContent = msg;
  el.style.color = erro ? "#f85149" : "#00ff88";
}

async function store() {
  return new ProviderStore();
}

/** Atualiza lista, select de API ativa e link para o gerenciador do PC. */
async function renderProviders() {
  const s = await store();
  const { providers, activeId } = await s.load();
  const select = document.getElementById("providerAtivo");
  select.replaceChildren(
    new Option("Ollama do launcher local (padrão)", ""),
    ...providers.map((p) => new Option(`${p.nome} — ${TIPOS[p.tipo] || p.tipo}`, p.id)),
  );
  select.value = activeId || "";
  const lista = document.getElementById("listaProviders");
  lista.replaceChildren(...providers.map((p) => {
    const div = document.createElement("div");
    div.style.cssText = "display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid #30363d;border-radius:8px;margin-bottom:8px;background:#161b22";
    const rotulo = document.createElement("span");
    rotulo.style.flex = "1";
    rotulo.textContent = `${p.id === activeId ? "⭐ " : ""}${p.nome} · ${p.model || "(sem modelo)"} · ${p.tipo === "openai" ? "API direta" : p.tipo === "gemini" ? "Gemini (API do Google)" : "Ollama"}`;
    const btnEditar = document.createElement("button");
    btnEditar.type = "button";
    btnEditar.textContent = "✏️ Editar";
    btnEditar.addEventListener("click", () => preencherForm(p));
    const btnExcluir = document.createElement("button");
    btnExcluir.type = "button";
    btnExcluir.textContent = "🗑️";
    btnExcluir.title = `Remover ${p.nome}`;
    btnExcluir.addEventListener("click", () => removerProvider(p));
    div.append(rotulo, btnEditar, btnExcluir);
    return div;
  }));
  const base = (await getSettings()).launcherUrl;
  document.getElementById("linkChavesApi").href = base + "/chaves-api.html";
  return { providers, activeId };
}

function preencherForm(p) {
  editingProviderId = p.id || "";
  document.getElementById("provNome").value = p.nome || "";
  document.getElementById("provTipo").value = p.tipo || "openai";
  document.getElementById("provBaseUrl").value = p.baseUrl || "";
  document.getElementById("provModel").value = p.model || "";
  document.getElementById("provKey").value = "";
  mostrarModoEdicao(true);
  provStatus(`Editando “${p.nome}”. Deixe a chave vazia para manter a atual.`);
}

function mostrarModoEdicao(editando) {
  document.getElementById("btnSalvarProvider").hidden = !editando;
  document.getElementById("btnTestarProvider").hidden = !editando;
  document.getElementById("btnCancelarProvider").hidden = !editando;
  document.getElementById("btnAddProvider").hidden = editando;
}

async function initProviders() {
  await renderProviders();
  mostrarModoEdicao(false);
  document.getElementById("providerAtivo").addEventListener("change", async (e) => {
    const s = await store();
    if (e.target.value) await s.setActive(e.target.value);
    await renderProviders().catch(showError);
    provStatus("API ativa atualizada.");
  });
  document.getElementById("btnAddProvider").addEventListener("click", () => {
    try {
      const p = normalizeProvider({
        nome: document.getElementById("provNome").value,
        tipo: document.getElementById("provTipo").value,
        baseUrl: document.getElementById("provBaseUrl").value,
        model: document.getElementById("provModel").value,
        apiKey: document.getElementById("provKey").value,
      });
      store().then(async (s) => {
        await s.save(p, { ativar: true });
        if (p.tipo !== "ollama") await requestHostPermission(p.baseUrl);
        await renderProviders();
        limparForm();
        provStatus(`✅ API “${p.nome}” adicionada e ativada.`);
      }).catch(showError);
    } catch (err) { provStatus(err.message, true); }
  });
  document.getElementById("btnSalvarProvider").addEventListener("click", () => {
    try {
      const raw = {
        id: editingProviderId,
        nome: document.getElementById("provNome").value,
        tipo: document.getElementById("provTipo").value,
        baseUrl: document.getElementById("provBaseUrl").value,
        model: document.getElementById("provModel").value,
        apiKey: document.getElementById("provKey").value,
      };
      store().then(async (s) => {
        // Sem chave digitada, o store preserva a já salva automaticamente.
        const p = normalizeProvider({ ...raw, id: editingProviderId });
        await s.save(p);
        if (p.tipo !== "ollama") await requestHostPermission(p.baseUrl);
        await renderProviders();
        limparForm();
        provStatus(`✅ API “${p.nome}” salva.`);
      }).catch(showError);
    } catch (err) { provStatus(err.message, true); }
  });
  document.getElementById("btnTestarProvider").addEventListener("click", () => {
    provStatus("🧪 Testando conexão…");
    try {
      const p = normalizeProvider({
        id: editingProviderId,
        nome: document.getElementById("provNome").value,
        tipo: document.getElementById("provTipo").value,
        baseUrl: document.getElementById("provBaseUrl").value,
        model: document.getElementById("provModel").value,
        apiKey: document.getElementById("provKey").value,
      });
      testarProvider(p).catch((err) => provStatus(err.message, true));
    } catch (err) { provStatus(err.message, true); }
  });
  document.getElementById("btnCancelarProvider").addEventListener("click", () => { limparForm(); provStatus(""); });
}

async function testarProvider(p) {
  if (p.tipo !== "ollama" && !await requestHostPermission(p.baseUrl)) {
    provStatus("Permissão do site da API não concedida.", true);
    return;
  }
  const t0 = Date.now();
  const resposta = p.tipo === "ollama"
    ? await testarOllamaLauncher(p)
    : await chatCompletion(p, { messages: [{ role: "user", content: "Responda apenas: ok" }], maxTokens: 10 });
  provStatus(`✅ OK em ${Date.now() - t0} ms — resposta: ${resposta.slice(0, 80)}`);
}

async function testarOllamaLauncher(p) {
  const settings = await getSettings();
  const res = await fetchLocal(settings.launcherUrl + "/ollama/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Mestre-Client": "browser-extension", "X-Mestre-Extension-Token": settings.extensionToken },
    body: JSON.stringify({ model: p.model || settings.analysisModel, messages: [{ role: "user", content: "Responda apenas: ok" }], stream: false, keep_alive: "5m" }),
  }, 90000);
  if (!res.ok) throw new Error("HTTP " + res.status + " ao falar com o launcher");
  const data = await res.json();
  return data.message?.content || "";
}

function limparForm() {
  editingProviderId = "";
  for (const id of ["provNome", "provBaseUrl", "provModel", "provKey"]) document.getElementById(id).value = "";
  document.getElementById("provTipo").value = "openai";
  mostrarModoEdicao(false);
}

async function removerProvider(p) {
  if (!confirm(`Remover a API “${p.nome}”? (A chave apagada não pode ser recuperada)`)) { provStatus("Remoção cancelada."); return; }
  const s = await store();
  await s.remove(p.id);
  await renderProviders().catch(showError);
  provStatus(`API “${p.nome}” removida.`);
}
