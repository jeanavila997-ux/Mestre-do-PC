/**
 * Página de memórias locais (memoria.html): CRUD no IndexedDB do navegador
 * via memory-db.js. Mesma massa de dados do painel Ferramentas → 🧠 Memória.
 */

import {
  salvarMemoria, listarMemorias, apagarMemoria, buscarMemorias,
  listarRegistrosBrutos,
} from "./memory-db.js";
import { baixarComPasta, sanitizarNome } from "./downloads.js";

const UI = {
  aviso: document.getElementById("aviso"),
  busca: document.getElementById("busca"),
  botaoBuscar: document.getElementById("botao-buscar"),
  botaoTodas: document.getElementById("botao-todas"),
  formulario: document.getElementById("formulario"),
  titulo: document.getElementById("titulo"),
  texto: document.getElementById("texto"),
  categoria: document.getElementById("categoria"),
  tags: document.getElementById("tags"),
  importancia: document.getElementById("importancia"),
  botaoExportar: document.getElementById("botao-exportar"),
  arquivoImport: document.getElementById("arquivo-importar"),
  estatisticas: document.getElementById("estatisticas"),
  tituloLista: document.getElementById("titulo-lista"),
  lista: document.getElementById("lista"),
  vazio: document.getElementById("vazio"),
};

function aviso(texto, erro = false) {
  UI.aviso.textContent = texto;
  UI.aviso.className = erro ? "erro" : "";
  if (texto && !erro) setTimeout(() => { if (UI.aviso.textContent === texto) UI.aviso.textContent = ""; }, 4000);
}

function escapeHtml(texto) {
  const div = document.createElement("div");
  div.textContent = String(texto ?? "");
  return div.innerHTML;
}

/** Linha da lista com botão de excluir. */
function itemDaMemoria(m) {
  const li = document.createElement("li");
  li.innerHTML = `
    <div class="titulo">${escapeHtml(m.titulo || "Sem título")}</div>
    <div>${escapeHtml(m.texto)}</div>
    <div class="meta">${escapeHtml([m.origem, m.criadoEm ? new Date(m.criadoEm).toLocaleString() : ""].filter(Boolean).join(" · "))}</div>
    <div class="acoes"><button type="button" data-id="${escapeHtml(m.id)}" title="Excluir">🗑️ Excluir</button></div>`;
  return li;
}

function desenhar(memorias, titulo = "Todas as memórias") {
  UI.tituloLista.textContent = titulo;
  UI.lista.replaceChildren(...memorias.map(itemDaMemoria));
  UI.vazio.hidden = memorias.length > 0;
  atualizarEstatisticas();
}

async function atualizarEstatisticas() {
  try {
    const brutos = await listarRegistrosBrutos();
    const ativas = brutos.filter((m) => m && m.status !== "deleted" && !m.deletedAt);
    UI.estatisticas.textContent = `${ativas.length} memória(s) ativa(s) · ${brutos.length - ativas.length} registro(s) de sincronização pendente(s).`;
  } catch {
    UI.estatisticas.textContent = "";
  }
}

async function recarregar(titulo = "Todas as memórias") {
  desenhar(await listarMemorias(), titulo);
}

async function listar() {
  const termo = UI.busca.value.trim();
  if (!termo) return recarregar();
  const achadas = await buscarMemorias(termo, { limiar: 0 });
  desenhar(achadas.filter((m) => m.pontuacao > 0 || achadas.length === 0), `Busca: “${termo}”`);
}

async function salvar(evento) {
  evento.preventDefault();
  try {
    const textoBase = UI.texto.value.trim();
    if (!textoBase) { aviso("Escreva o que lembrar.", true); return; }
    const extras = [];
    const tags = UI.tags.value.split(",").map((t) => t.trim()).filter(Boolean);
    if (tags.length) extras.push(`tags: ${tags.join(", ")}`);
    const importancia = Number(UI.importancia.value) || 3;
    if (importancia !== 3) extras.push(`importância ${importancia}`);
    const texto = extras.length ? `${textoBase}\n(${extras.join(" · ")})` : textoBase;
    const r = await salvarMemoria({
      texto,
      titulo: UI.titulo.value.trim(),
      origem: UI.categoria.value.trim(),
    });
    aviso(r.adicionada ? "✅ Memória salva." : "Esta memória já existe (não duplicada).");
    if (r.adicionada) UI.formulario.reset();
    await listar();
  } catch (e) {
    aviso(e.message, true);
  }
}

async function apagar(evento) {
  const botao = evento.target.closest("button[data-id]");
  if (!botao || !confirm("Excluir esta memória?")) return;
  try {
    await apagarMemoria(botao.dataset.id);
    await listar();
  } catch (e) {
    aviso(e.message, true);
  }
}

async function exportar() {
  try {
    const nome = `memorias-mestre-${new Date().toISOString().slice(0, 10)}.json`;
    const caminho = await baixarComPasta(nome, JSON.stringify(await listarRegistrosBrutos(), null, 2), "application/json;charset=utf-8");
    aviso(`✅ Exportado: ${caminho}`);
  } catch (e) {
    aviso(e.message, true);
  }
}

/** Importa a lista de memórias de um JSON exportado por esta página. */
async function importar(arquivo) {
  if (!arquivo) return;
  try {
    const bruto = JSON.parse(await arquivo.text());
    const lista = Array.isArray(bruto) ? bruto : [];
    let salvos = 0;
    for (const m of lista) {
      const texto = String(m?.texto || m?.content || "").trim();
      if (!texto) continue;
      const r = await salvarMemoria({ texto, titulo: m?.titulo || "", origem: m?.origem || "importado" });
      if (r.adicionada) salvos += 1;
    }
    aviso(`✅ Importadas ${salvos} de ${lista.length} memória(s) (duplicadas ignoradas).`);
    await listar();
  } catch (e) {
    aviso("Falha ao importar: " + e.message, true);
  } finally {
    UI.arquivoImport.value = "";
  }
}

UI.formulario.addEventListener("submit", salvar);
UI.botaoBuscar.addEventListener("click", () => listar().catch((e) => aviso(e.message, true)));
UI.botaoTodas.addEventListener("click", () => recarregar().catch((e) => aviso(e.message, true)));
UI.botaoExportar.addEventListener("click", () => exportar().catch((e) => aviso(e.message, true)));
UI.arquivoImport.addEventListener("change", () => importar(UI.arquivoImport.files?.[0]));
UI.lista.addEventListener("click", (e) => apagar(e).catch((e2) => aviso(e2.message, true)));
UI.busca.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); listar().catch((err) => aviso(err.message, true)); } });

recarregar().catch((e) => aviso(e.message, true));
