/**
 * Página de chat da extensão. Conversa com a API de IA escolhida
 * (OpenAI-compatível, direto do navegador) ou com o Ollama do launcher.
 * Streaming, histórico local e acervo de
 * habilidades sugeridas a partir do JSON da página em uso.
 */

import { getSettings } from "./settings.js";
import { ProviderStore } from "./llm-providers.js";
import { chatWithAI, chatWithAIStream } from "./mestre-api.js";
import { buildPageSummary, canScriptUrl, formatJson } from "./tools-core.js";
import { extractPageRaw } from "./page-scripts.js";
import {
  criarMensagem, normalizarHistorico, historicoParaModelo,
  blocosDeTexto, tituloDaConversa, montarPromptHabilidades,
  extrairJson, validarHabilidades, normalizarSalvas, mesclarHabilidades,
  perguntaDaHabilidade, lerArquivoHabilidades, conversaParaMarkdown, LIMITE_TEXTO,
  extrairFatosMemoria, montarContextoMemoria,
} from "./chat-core.js";
import { buscarMemorias, salvarMemoria } from "./memory-db.js";

const CHAVES = {
  historico: "chatMessages",
  provedor: "chatProviderId",
  modelo: "chatModelOllama",
  jsonPagina: "chatPageJson",
  habilidades: "chatSkills",
};

const UI = {
  lista: document.getElementById("lista"),
  entrada: document.getElementById("entrada"),
  btnEnviar: document.getElementById("btnEnviar"),
  btnLimpar: document.getElementById("btnLimpar"),
  btnSelecao: document.getElementById("btnSelecao"),
  btnHabilidades: document.getElementById("btnHabilidades"),
  btnJson: document.getElementById("btnJson"),
  btnOptions: document.getElementById("btnOptions"),
  btnPainel: document.getElementById("btnPainel"),
  contHabilidades: document.getElementById("contHabilidades"),
  provedor: document.getElementById("provedor"),
  modeloWrap: document.getElementById("modeloWrap"),
  modelo: document.getElementById("modelo"),
  resumoModelo: document.getElementById("resumoModelo"),
  status: document.getElementById("status"),
  alvoPagina: document.getElementById("alvoPagina"),
  contador: document.getElementById("contador"),
  painel: document.getElementById("painel"),
  painelInfo: document.getElementById("painelInfo"),
  listaHabilidades: document.getElementById("listaHabilidades"),
  btnExportar: document.getElementById("btnExportar"),
  btnImportar: document.getElementById("btnImportar"),
  arquivoImport: document.getElementById("arquivoImport"),
  btnExportarConversa: document.getElementById("btnExportarConversa"),
  btnLimparHabilidades: document.getElementById("btnLimparHabilidades"),
  btnFecharPainel: document.getElementById("btnFecharPainel"),
};

let mensagens = [];
let habilidades = [];
let enviando = false;
let controladorAbort = null;

/* ---------- utilidades de UI ---------- */

function status(texto, tipo = "") {
  UI.status.textContent = texto || "";
  UI.status.className = "status" + (tipo ? " " + tipo : "");
}

function atualizarContador() {
  UI.contador.textContent = `${UI.entrada.value.length}/${LIMITE_TEXTO}`;
}

function atualizarModeloVisivel() {
  UI.modeloWrap.hidden = UI.provedor.value !== "";
  atualizarResumoModelo();
}

function atualizarResumoModelo() {
  const nome = UI.provedor.value
    ? UI.provedor.selectedOptions[0]?.textContent || "Provedor selecionado"
    : `Ollama · ${UI.modelo.value.trim() || "modelo padrão"}`;
  UI.resumoModelo.textContent = nome;
  UI.resumoModelo.title = nome;
}

function mostrarPainel(aberto) {
  UI.painel.hidden = !aberto;
  UI.btnPainel.setAttribute("aria-expanded", String(aberto));
}

function opcoesDeEnvio() {
  return {
    model: UI.modelo.value.trim().replace(/\s+/g, ""),
    providerId: UI.provedor.value || undefined,
  };
}

function inserirNoCampo(extra) {
  const atual = UI.entrada.value;
  UI.entrada.value = (atual.trim() ? atual.replace(/\s*$/, "") + "\n\n" : "") + extra;
  atualizarContador();
  UI.entrada.focus();
}

/** Baixa na pasta memorizada (configuração "pasta de download"); cai para o download padrão se indisponível. */
async function baixarArquivo(nome, texto, tipo = "application/json") {
  try {
    const { baixarComPasta } = await import("./downloads.js");
    return await baixarComPasta(nome, texto, tipo);
  } catch {
    const blob = new Blob([texto], { type: tipo });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

function baixarJson(nome, valor) {
  baixarArquivo(nome, formatJson(valor), "application/json");
}

/* ---------- provedores ---------- */

async function carregarProvedores(selecionado) {
  let lista = [];
  try { lista = await new ProviderStore().list(); } catch { /* sem storage: só launcher */ }
  const opcoes = [
    new Option("Ollama do launcher (token da extensão)", ""),
    ...lista.map((p) => new Option(p.nome + (p.model ? ` · ${p.model}` : ""), p.id)),
  ];
  UI.provedor.replaceChildren(...opcoes);
  UI.provedor.value = lista.some((p) => p.id === selecionado) ? selecionado : "";
  atualizarModeloVisivel();
}

/* ---------- render ---------- */

function renderizarMensagem(m, { indice = -1, pendente = false } = {}) {
  const artigo = document.createElement("article");
  artigo.className = "msg " + m.role + (pendente ? " pendente" : "");
  const rotulo = document.createElement("div");
  rotulo.className = "rotulo";
  rotulo.textContent = m.role === "user" ? "Você" : "IA";
  const corpo = document.createElement("div");
  corpo.className = "corpo";
  for (const bloco of blocosDeTexto(m.content)) {
    if (bloco.tipo === "codigo") {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      if (bloco.linguagem) code.setAttribute("data-linguagem", bloco.linguagem);
      code.textContent = bloco.conteudo;
      pre.append(code);
      corpo.append(pre);
    } else {
      const p = document.createElement("p");
      p.textContent = bloco.conteudo;
      corpo.append(p);
    }
  }
  artigo.append(rotulo, corpo);

  if (m.role === "assistant" && !pendente) {
    const acoes = document.createElement("div");
    acoes.className = "msg-acoes";
    const copiar = document.createElement("button");
    copiar.textContent = "⧉ Copiar";
    copiar.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(m.content); status("Resposta copiada.", "ok"); }
      catch (e) { status("Não consegui copiar: " + e.message, "erro"); }
    });
    acoes.append(copiar);
    const ehUltima = indice === mensagens.length - 1;
    if (ehUltima && !enviando) {
      const regerar = document.createElement("button");
      regerar.textContent = "↻ Regerar";
      regerar.addEventListener("click", () => regerarResposta());
      acoes.append(regerar);
    }
    artigo.append(acoes);
  }
  return artigo;
}

function desenhar() {
  document.title = `💬 ${tituloDaConversa(mensagens)} — Mestre do PC`;
  UI.lista.replaceChildren();
  if (!mensagens.length) {
    const vazio = document.createElement("div");
    vazio.className = "vazio";
    const titulo = document.createElement("strong");
    titulo.textContent = "O que vamos explorar?";
    const dica = document.createElement("p");
    dica.textContent = "Faça uma pergunta, traga uma seleção da página ou descubra novas habilidades.";
    vazio.append(titulo, dica);
    UI.lista.append(vazio);
    return;
  }
  UI.lista.append(...mensagens.map((m, i) => renderizarMensagem(m, { indice: i })));
  UI.lista.lastElementChild?.scrollIntoView({ block: "end" });
}

function desenharHabilidades() {
  UI.contHabilidades.textContent = String(habilidades.length);
  UI.painelInfo.textContent = habilidades.length
    ? `${habilidades.length} salva(s) — use em qualquer conversa`
    : "Nenhuma habilidade salva ainda";
  UI.listaHabilidades.replaceChildren();
  if (!habilidades.length) {
    const vazio = document.createElement("div");
    vazio.className = "hab-vazio";
    vazio.textContent = "Abra uma página e use ✨ Sugerir habilidades para criar o acervo.";
    UI.listaHabilidades.append(vazio);
    return;
  }
  for (const h of habilidades) {
    const card = document.createElement("div");
    card.className = "hab";
    const cab = document.createElement("div");
    cab.className = "hab-cab";
    const nome = document.createElement("span");
    nome.className = "hab-nome";
    nome.textContent = h.nome;
    cab.append(nome);
    if (h.origem) {
      const origem = document.createElement("span");
      origem.className = "hab-origem";
      origem.textContent = h.origem;
      cab.append(origem);
    }
    card.append(cab);
    if (h.descricao) {
      const desc = document.createElement("div");
      desc.className = "hab-desc";
      desc.textContent = h.descricao;
      card.append(desc);
    }
    const acoes = document.createElement("div");
    acoes.className = "hab-acoes";
    const usar = document.createElement("button");
    usar.textContent = "💬 Usar no chat";
    usar.addEventListener("click", () => {
      inserirNoCampo(perguntaDaHabilidade(h, { pagina: h.origem }));
      status(`Habilidade "${h.nome}" pronta no campo.`, "ok");
    });
    const copiar = document.createElement("button");
    copiar.textContent = "⧉ JSON";
    copiar.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(formatJson(h)); status("Habilidade copiada.", "ok"); }
      catch (e) { status(e.message, "erro"); }
    });
    const remover = document.createElement("button");
    remover.textContent = "🗑️ Remover";
    remover.addEventListener("click", () => removerHabilidade(h.id));
    acoes.append(usar, copiar, remover);
    card.append(acoes);
    UI.listaHabilidades.append(card);
  }
}

/* ---------- persistência ---------- */

async function persistir() {
  await chrome.storage.local.set({ [CHAVES.historico]: mensagens.slice(-200) });
}

async function salvarHabilidades() {
  await chrome.storage.local.set({ [CHAVES.habilidades]: habilidades });
}

async function removerHabilidade(id) {
  habilidades = habilidades.filter((h) => h.id !== id);
  await salvarHabilidades();
  desenharHabilidades();
  status("Habilidade removida.");
}

/* ---------- carga inicial ---------- */

async function carregar() {
  const salvo = await chrome.storage.local.get([
    CHAVES.historico, CHAVES.provedor, CHAVES.modelo, CHAVES.habilidades,
  ]);
  mensagens = normalizarHistorico(salvo[CHAVES.historico]);
  habilidades = normalizarSalvas(salvo[CHAVES.habilidades]);
  await carregarProvedores(String(salvo[CHAVES.provedor] || ""));
  const settings = await getSettings();
  UI.modelo.value = String(salvo[CHAVES.modelo] || settings.analysisModel || "");
  atualizarResumoModelo();
  const preenchido = new URLSearchParams(location.search).get("texto");
  if (preenchido) inserirNoCampo(String(preenchido).slice(0, 4000));
  // Painel lateral não aceita query string: o texto vem por storage.session.
  try {
    const { pendingPrompt } = await chrome.storage.session.get("pendingPrompt");
    if (pendingPrompt) {
      inserirNoCampo(String(pendingPrompt).slice(0, 4000));
      await chrome.storage.session.remove("pendingPrompt");
    }
  } catch { /* sem storage.session */ }
  atualizarContador();
  desenhar();
  desenharHabilidades();
  await atualizarAlvo();
}

/* ---------- conversa ---------- */

/** Bolha provisória que recebe o texto token a token. */
function bolhaStreaming() {
  const artigo = document.createElement("article");
  artigo.className = "msg assistant pendente";
  artigo.id = "msgStream";
  const rotulo = document.createElement("div");
  rotulo.className = "rotulo";
  rotulo.textContent = "IA";
  const corpo = document.createElement("div");
  corpo.className = "corpo";
  corpo.textContent = "…";
  artigo.append(rotulo, corpo);
  UI.lista.append(artigo);
  artigo.scrollIntoView({ block: "end" });
  return corpo;
}

function parar() {
  if (!enviando || !controladorAbort) return;
  controladorAbort.abort();
  status("Interrompendo…");
}

/** Envia o histórico e escreve a resposta em streaming na tela. */
async function responder() {
  enviando = true;
  UI.btnEnviar.disabled = false;
  UI.btnEnviar.textContent = "⏹ Parar";
  UI.btnHabilidades.disabled = true;
  controladorAbort = new AbortController();
  const assinatura = controladorAbort;
  const corpo = bolhaStreaming();
  let acumulado = "";
  let interrompido = false;
  try {
    // Memória local: injeta as lembranças mais relevantes na mensagem mais recente.
    let historico = historicoParaModelo(mensagens);
    try {
      const consulta = mensagens.slice(-3).filter((m) => m.role === "user").map((m) => m.content).join(" ").slice(0, 400).trim();
      if (consulta && historico.length) {
        const achadas = await buscarMemorias(consulta, { k: 3 });
        const bloco = montarContextoMemoria(achadas.map((m) => ({ texto: m.texto })));
        if (bloco) {
          const ultima = historico[historico.length - 1];
          historico = [...historico.slice(0, -1), { ...ultima, content: bloco + "\n\n" + ultima.content }];
        }
      }
    } catch { /* sem memória, segue o show */ }
    const texto = await chatWithAIStream(historico, {
      ...opcoesDeEnvio(),
      signal: assinatura.signal,
      onDelta: (delta) => {
        acumulado += delta;
        corpo.textContent = acumulado;
        corpo.scrollIntoView({ block: "end" });
      },
    });
    mensagens.push(criarMensagem("assistant", texto));
    status("");
  } catch (e) {
    if (assinatura.signal.aborted || e?.name === "AbortError") {
      interrompido = true;
      if (acumulado.trim()) mensagens.push(criarMensagem("assistant", acumulado));
      status("Resposta interrompida.");
    } else {
      status("Falha ao falar com a IA: " + e.message, "erro");
    }
  } finally {
    controladorAbort = null;
    enviando = false;
    UI.btnEnviar.disabled = false;
    UI.btnEnviar.textContent = "Enviar";
    UI.btnHabilidades.disabled = false;
    document.getElementById("msgStream")?.remove();
    await persistir();
    desenhar();
    if (!interrompido) UI.entrada.focus();
  }
}

async function enviar() {
  if (enviando) { parar(); return; }
  let nova;
  try {
    nova = criarMensagem("user", UI.entrada.value);
  } catch (e) {
    status(e.message, "erro");
    UI.entrada.focus();
    return;
  }
  mensagens.push(nova);
  UI.entrada.value = "";
  atualizarContador();
  status("");
  desenhar();
  await persistir();
  capturarMemoriasDaMensagem(nova.content);
  await responder();
}

/** Guarda fatos ("lembre…", "prefiro…", "me chamo…") na memória local (IndexedDB). Nunca bloqueia o chat. */
async function capturarMemoriasDaMensagem(texto) {
  try {
    const fatos = extrairFatosMemoria(texto);
    if (!fatos.length) return;
    let salvas = 0;
    for (const fato of fatos) {
      const r = await salvarMemoria({ texto: fato, origem: "chat" });
      if (r.adicionada) salvas += 1;
    }
    if (salvas) {
      status(`🧠 ${salvas} lembrança(s) anotada(s) na memória (Ferramentas → 🧠 para gerir).`, "ok");
      // Gatilho automático: dois modelos independentes compactam a memória quando enche.
      try {
        const { talvezConsolidar } = await import("./memory-consolidar.js");
        await talvezConsolidar();
      } catch { /* consolidação nunca bloqueia o chat */ }
    }
  } catch { /* memória nunca bloqueia o chat */ }
}

/** Refaz a última resposta, mantendo a pergunta. */
async function regerarResposta() {
  if (enviando || mensagens.at(-1)?.role !== "assistant") return;
  mensagens.pop();
  status("Regerando resposta…");
  desenhar();
  await persistir();
  await responder();
}

async function limpar() {
  if (!mensagens.length) { status("A conversa já está vazia."); return; }
  if (!confirm("Apagar a conversa deste navegador?")) return;
  mensagens = [];
  await persistir();
  desenhar();
  status("Conversa apagada.", "ok");
}

/* ---------- página em uso ---------- */

/** Mostra na barra qual é a página alvo (host), seguindo a troca de aba. */
async function atualizarAlvo() {
  try {
    const aba = await abaAlvo();
    UI.alvoPagina.textContent = "🎯 " + (() => { try { return new URL(aba.url).host || aba.url; } catch { return aba.url || "página"; } })();
    UI.alvoPagina.title = aba.url || "";
  } catch {
    UI.alvoPagina.textContent = "🎯 sem página";
    UI.alvoPagina.title = "Abra o chat estando numa página http(s)";
  }
}

async function abaAlvo() {
  const id = Number(new URLSearchParams(location.search).get("tabId"));
  if (Number.isInteger(id) && id > 0) {
    try {
      const aba = await chrome.tabs.get(id);
      if (aba?.id && canScriptUrl(aba.url || "")) return aba;
    } catch { /* aba fechada: escolhe outra */ }
  }
  // No painel lateral a aba ativa da janela é a própria página (o painel não é aba).
  try {
    const [ativa] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (ativa?.id && canScriptUrl(ativa.url || "")) return ativa;
  } catch { /* sem permissão de abas */ }
  const abas = await chrome.tabs.query({});
  const candidatas = abas
    .filter((t) => t.id && canScriptUrl(t.url || ""))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  if (!candidatas.length) throw new Error("Nenhuma página aberta para analisar. Abra o chat pelo popup estando na página.");
  return candidatas[0];
}

async function jsonDaPagina() {
  const aba = await abaAlvo();
  const [resultado] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: extractPageRaw });
  const raw = resultado?.result;
  if (!raw) throw new Error("Não consegui ler a página em uso.");
  const resumo = buildPageSummary(raw);
  const json = formatJson({ ...resumo, texto: String(raw.text || "").slice(0, 2500) });
  await chrome.storage.local.set({ [CHAVES.jsonPagina]: json.slice(0, 8000) });
  return { aba, json };
}

async function sugerirHabilidades() {
  if (enviando) return;
  enviando = true;
  UI.btnEnviar.disabled = true;
  UI.btnHabilidades.disabled = true;
  try {
    status("Lendo a página em uso…");
    const { aba, json } = await jsonDaPagina();
    const resumo = extrairJson(json).valor || {};
    status("Pedindo sugestões à IA…");
    const prompt = montarPromptHabilidades({ titulo: resumo.titulo, url: resumo.url, json });
    const resposta = await chatWithAI([{ role: "user", content: prompt }], opcoesDeEnvio());
    const leitura = extrairJson(resposta);
    const sugeridas = leitura.ok ? validarHabilidades(leitura.valor) : [];
    const acervo = mesclarHabilidades(habilidades, sugeridas, { origem: resumo.url || aba.url || "" });
    habilidades = acervo.habilidades;
    await salvarHabilidades();
    desenharHabilidades();
    const conteudo = sugeridas.length
      ? `Habilidades sugeridas para ${resumo.titulo || "a página"}:\n\n\`\`\`json\n${formatJson(sugeridas)}\n\`\`\`\n\n` +
        `Salvas no acervo: ${acervo.adicionadas} nova(s), ${acervo.total} no total (🗂️ Habilidades).`
      : `A IA não devolveu JSON válido de habilidades. Resposta:\n\n${resposta}`;
    mensagens.push(criarMensagem("assistant", conteudo));
    await persistir();
    desenhar();
    if (sugeridas.length) {
      status(`${sugeridas.length} habilidade(s) sugerida(s); ${acervo.adicionadas} nova(s) no acervo.`, "ok");
      mostrarPainel(true);
    } else {
      status("Resposta sem JSON: veja a mensagem.", "erro");
    }
  } catch (e) {
    status("Falha ao sugerir habilidades: " + e.message, "erro");
  } finally {
    enviando = false;
    UI.btnEnviar.disabled = false;
    UI.btnHabilidades.disabled = false;
  }
}

async function inserirJsonDaPagina() {
  try {
    const salvo = (await chrome.storage.local.get(CHAVES.jsonPagina))[CHAVES.jsonPagina];
    const json = salvo || (await jsonDaPagina()).json;
    inserirNoCampo(json);
    status(salvo ? "JSON da última página inserido." : "JSON da página inserido.", "ok");
  } catch (e) {
    status(e.message, "erro");
  }
}

async function usarSelecao() {
  try {
    const aba = await abaAlvo();
    const [resultado] = await chrome.scripting.executeScript({
      target: { tabId: aba.id },
      func: () => String(window.getSelection() || "").trim().slice(0, 4000),
    });
    const selecao = String(resultado?.result || "");
    if (!selecao) throw new Error("Nada selecionado na página.");
    inserirNoCampo(selecao);
    status("Seleção inserida.", "ok");
  } catch (e) {
    status(e.message, "erro");
  }
}

/* ---------- acervo ---------- */

async function exportarHabilidades() {
  if (!habilidades.length) { status("Nada para exportar ainda."); return; }
  const nome = `mestre-habilidades-${new Date().toISOString().slice(0, 10)}.json`;
  baixarJson(nome, { geradoEm: new Date().toISOString(), total: habilidades.length, habilidades });
  status(`Exportado: ${nome}`, "ok");
}

/** Importa habilidades de um JSON exportado (array ou {habilidades:[...]}). */
async function importarHabilidades(arquivo) {
  if (!arquivo) return;
  try {
    const texto = await arquivo.text();
    const leitura = lerArquivoHabilidades(texto);
    if (!leitura.ok) throw new Error(leitura.erro);
    const acervo = mesclarHabilidades(habilidades, leitura.habilidades, { origem: "importado" });
    habilidades = acervo.habilidades;
    await salvarHabilidades();
    desenharHabilidades();
    mostrarPainel(true);
    status(`${leitura.habilidades.length} lida(s); ${acervo.adicionadas} nova(s), ${acervo.total} no acervo.`, "ok");
  } catch (e) {
    status("Falha ao importar: " + e.message, "erro");
  } finally {
    UI.arquivoImport.value = "";
  }
}

function exportarConversa() {
  if (!mensagens.length) { status("Nada para exportar ainda."); return; }
  const nome = `mestre-conversa-${new Date().toISOString().slice(0, 10)}.md`;
  baixarArquivo(nome, conversaParaMarkdown(mensagens, { titulo: tituloDaConversa(mensagens) }), "text/markdown");
  status("Conversa exportada: " + nome, "ok");
}

async function limparHabilidades() {
  if (!habilidades.length) { status("O acervo está vazio."); return; }
  if (!confirm("Remover todas as habilidades salvas?")) return;
  habilidades = [];
  await salvarHabilidades();
  desenharHabilidades();
  status("Acervo limpo.");
}

/* ---------- eventos ---------- */

function ligarEventos() {
  UI.btnEnviar.addEventListener("click", enviar);
  UI.btnLimpar.addEventListener("click", limpar);
  UI.btnSelecao.addEventListener("click", usarSelecao);
  UI.btnHabilidades.addEventListener("click", sugerirHabilidades);
  UI.btnJson.addEventListener("click", inserirJsonDaPagina);
  UI.btnOptions.addEventListener("click", () => chrome.runtime.openOptionsPage());
  UI.btnPainel.addEventListener("click", () => { mostrarPainel(UI.painel.hidden); });
  UI.btnFecharPainel.addEventListener("click", () => {
    mostrarPainel(false);
    UI.btnPainel.focus();
  });
  UI.btnExportar.addEventListener("click", exportarHabilidades);
  UI.btnImportar.addEventListener("click", () => UI.arquivoImport.click());
  UI.arquivoImport.addEventListener("change", () => importarHabilidades(UI.arquivoImport.files?.[0]));
  UI.btnExportarConversa.addEventListener("click", exportarConversa);
  UI.btnLimparHabilidades.addEventListener("click", limparHabilidades);
  UI.entrada.addEventListener("input", atualizarContador);
  UI.entrada.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      enviar();
    }
  });
  UI.provedor.addEventListener("change", async () => {
    atualizarModeloVisivel();
    await chrome.storage.local.set({ [CHAVES.provedor]: UI.provedor.value });
  });
  UI.modelo.addEventListener("change", () => {
    atualizarResumoModelo();
    chrome.storage.local.set({ [CHAVES.modelo]: UI.modelo.value.trim() });
  });
  // Painel lateral: acompanha a troca de aba para manter o alvo correto.
  chrome.tabs.onActivated.addListener(() => { atualizarAlvo(); });
  chrome.tabs.onUpdated.addListener((_id, info) => {
    if (info.status === "complete") atualizarAlvo();
  });
}

document.addEventListener("DOMContentLoaded", () => {
  ligarEventos();
  carregar().catch((e) => status(e.message, "erro"));
});
