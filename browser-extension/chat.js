/**
 * Página de chat da extensão. Conversa com a API de IA escolhida
 * (OpenAI-compatível, direto do navegador) ou com o Ollama do launcher.
 * Sem streaming e sem ferramentas: só mensagens e histórico local.
 */

import { getSettings } from "./settings.js";
import { ProviderStore } from "./llm-providers.js";
import { chatWithAI } from "./mestre-api.js";
import { buildPageSummary, canScriptUrl, formatJson } from "./tools-core.js";
import { extractPageRaw } from "./page-scripts.js";
import {
  criarMensagem, normalizarHistorico, historicoParaModelo,
  blocosDeTexto, tituloDaConversa, montarPromptHabilidades,
  extrairJson, validarHabilidades, LIMITE_TEXTO,
} from "./chat-core.js";

const CHAVES = {
  historico: "chatMessages",
  provedor: "chatProviderId",
  modelo: "chatModelOllama",
  jsonPagina: "chatPageJson",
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
  provedor: document.getElementById("provedor"),
  modeloWrap: document.getElementById("modeloWrap"),
  modelo: document.getElementById("modelo"),
  status: document.getElementById("status"),
  contador: document.getElementById("contador"),
};

let mensagens = [];
let enviando = false;

function status(texto, tipo = "") {
  UI.status.textContent = texto || "";
  UI.status.className = "status" + (tipo ? " " + tipo : "");
}

function atualizarContador() {
  UI.contador.textContent = `${UI.entrada.value.length}/${LIMITE_TEXTO}`;
}

function atualizarModeloVisivel() {
  UI.modeloWrap.hidden = UI.provedor.value !== "";
}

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

function renderizarMensagem(m, { pendente = false } = {}) {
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
  return artigo;
}

function desenhar() {
  document.title = `💬 ${tituloDaConversa(mensagens)} — Mestre do PC`;
  UI.lista.replaceChildren();
  if (!mensagens.length) {
    const vazio = document.createElement("div");
    vazio.className = "vazio";
    vazio.textContent = "Nenhuma mensagem ainda. Pergunte algo para começar.";
    UI.lista.append(vazio);
    return;
  }
  UI.lista.append(...mensagens.map((m) => renderizarMensagem(m)));
  UI.lista.lastElementChild?.scrollIntoView({ block: "end" });
}

async function persistir() {
  await chrome.storage.local.set({ [CHAVES.historico]: mensagens.slice(-200) });
}

async function carregar() {
  const salvo = await chrome.storage.local.get([CHAVES.historico, CHAVES.provedor, CHAVES.modelo]);
  mensagens = normalizarHistorico(salvo[CHAVES.historico]);
  await carregarProvedores(String(salvo[CHAVES.provedor] || ""));
  const settings = await getSettings();
  UI.modelo.value = String(salvo[CHAVES.modelo] || settings.analysisModel || "");
  atualizarContador();
  desenhar();
}

async function enviar() {
  if (enviando) return;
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
  enviando = true;
  UI.btnEnviar.disabled = true;
  UI.btnEnviar.textContent = "⏳ Pensando…";
  status("");
  desenhar();

  const pensando = renderizarMensagem({ role: "assistant", content: "Pensando…" }, { pendente: true });
  pensando.id = "msgPendente";
  UI.lista.append(pensando);
  pensando.scrollIntoView({ block: "end" });

  try {
    await persistir();
    const resposta = await chatWithAI(historicoParaModelo(mensagens), opcoesDeEnvio());
    mensagens.push(criarMensagem("assistant", resposta));
    status("");
  } catch (e) {
    status("Falha ao falar com a IA: " + e.message, "erro");
  } finally {
    enviando = false;
    UI.btnEnviar.disabled = false;
    UI.btnEnviar.textContent = "Enviar";
    document.getElementById("msgPendente")?.remove();
    await persistir();
    desenhar();
    UI.entrada.focus();
  }
}

async function limpar() {
  if (!mensagens.length) { status("A conversa já está vazia."); return; }
  if (!confirm("Apagar a conversa deste navegador?")) return;
  mensagens = [];
  await persistir();
  desenhar();
  status("Conversa apagada.", "ok");
}

/** Aba da página em uso: a que estava ativa quando o chat foi aberto (tabId)
 *  ou a página http(s) acessada mais recentemente. */
async function abaAlvo() {
  const id = Number(new URLSearchParams(location.search).get("tabId"));
  if (Number.isInteger(id) && id > 0) {
    try {
      const aba = await chrome.tabs.get(id);
      if (aba?.id && canScriptUrl(aba.url || "")) return aba;
    } catch { /* aba fechada: escolhe outra */ }
  }
  const abas = await chrome.tabs.query({});
  const candidatas = abas
    .filter((t) => t.id && canScriptUrl(t.url || ""))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  if (!candidatas.length) throw new Error("Nenhuma página aberta para analisar. Abra o chat pelo popup estando na página.");
  return candidatas[0];
}

/** Lê a página em uso e devolve o resumo em JSON (texto formatado) + a aba. */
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

function opcoesDeEnvio() {
  return {
    model: UI.modelo.value.trim().replace(/\s+/g, ""),
    providerId: UI.provedor.value || undefined,
  };
}

/** Pede à IA habilidades personalizadas a partir do JSON extraído da página. */
async function sugerirHabilidades() {
  if (enviando) return;
  enviando = true;
  UI.btnEnviar.disabled = true;
  UI.btnHabilidades.disabled = true;
  try {
    status("Lendo a página em uso…");
    const { json } = await jsonDaPagina();
    const resumo = extrairJson(json).valor || {};
    status("Pedindo sugestões à IA…");
    const prompt = montarPromptHabilidades({ titulo: resumo.titulo, url: resumo.url, json });
    const resposta = await chatWithAI([{ role: "user", content: prompt }], opcoesDeEnvio());
    const leitura = extrairJson(resposta);
    const habilidades = leitura.ok ? validarHabilidades(leitura.valor) : [];
    const conteudo = habilidades.length
      ? `Habilidades sugeridas para ${resumo.titulo || "a página"}:\n\n\`\`\`json\n${formatJson(habilidades)}\n\`\`\``
      : `A IA não devolveu JSON válido de habilidades. Resposta:\n\n${resposta}`;
    mensagens.push(criarMensagem("assistant", conteudo));
    await persistir();
    desenhar();
    status(
      habilidades.length ? `${habilidades.length} habilidade(s) sugerida(s). JSON da página disponível em "📥 JSON da página".` : "Resposta sem JSON: veja a mensagem.",
      habilidades.length ? "ok" : "erro",
    );
  } catch (e) {
    status("Falha ao sugerir habilidades: " + e.message, "erro");
  } finally {
    enviando = false;
    UI.btnEnviar.disabled = false;
    UI.btnHabilidades.disabled = false;
  }
}

/** Insere no campo o JSON já extraído da página em uso (ou extrai na hora). */
async function inserirJsonDaPagina() {
  try {
    const salvo = (await chrome.storage.local.get(CHAVES.jsonPagina))[CHAVES.jsonPagina];
    const json = salvo || (await jsonDaPagina()).json;
    UI.entrada.value = (UI.entrada.value.trim() ? UI.entrada.value.replace(/\s*$/, "") + "\n\n" : "") + json;
    atualizarContador();
    UI.entrada.focus();
    status(salvo ? "JSON da última página inserido." : "JSON da página inserido.", "ok");
  } catch (e) {
    status(e.message, "erro");
  }
}

/** Insere o texto selecionado na aba ativa (exige activeTab, já declarada). */
async function usarSelecao() {
  try {
    const aba = await abaAlvo();
    const [resultado] = await chrome.scripting.executeScript({
      target: { tabId: aba.id },
      func: () => String(window.getSelection() || "").trim().slice(0, 4000),
    });
    const selecao = String(resultado?.result || "");
    if (!selecao) throw new Error("Nada selecionado na página.");
    const atual = UI.entrada.value;
    UI.entrada.value = (atual ? atual.replace(/\s*$/, "") + "\n\n" : "") + selecao;
    atualizarContador();
    UI.entrada.focus();
    status("Seleção inserida.", "ok");
  } catch (e) {
    status(e.message, "erro");
  }
}

function ligarEventos() {
  UI.btnEnviar.addEventListener("click", enviar);
  UI.btnLimpar.addEventListener("click", limpar);
  UI.btnSelecao.addEventListener("click", usarSelecao);
  UI.btnHabilidades.addEventListener("click", sugerirHabilidades);
  UI.btnJson.addEventListener("click", inserirJsonDaPagina);
  UI.btnOptions.addEventListener("click", () => chrome.runtime.openOptionsPage());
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
    chrome.storage.local.set({ [CHAVES.modelo]: UI.modelo.value.trim() });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  ligarEventos();
  carregar().catch((e) => status(e.message, "erro"));
});
