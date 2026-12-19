/**
 * Memória local do Mestre do PC, guardada no IndexedDB do navegador
 * ("internetdb" do usuário 🙂). Sem rede: cada memória é texto + origem +
 * hora; o vetor de embedding (opcional) entra via Ollama pelo launcher e fica
 * salvo junto, para busca semântica offline.
 *
 * Funções puras de pontuação/limite vivem em chat-core.js (testáveis no Node);
 * aqui só o acesso ao IndexedDB.
 */

import { LIMITE_MEMORIAS, normalizarMemorias, pontuarMemoria } from "./chat-core.js";

const DB_NOME = "mestre-memoria";
const DB_VERSAO = 1;
const LOJA = "memorias";

function abrirBanco() {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open(DB_NOME, DB_VERSAO);
    pedido.onupgradeneeded = () => {
      pedido.result.createObjectStore(LOJA, { keyPath: "id" });
    };
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error || new Error("Falha ao abrir o IndexedDB."));
  });
}

/** Executa fn(store) numa transação e resolve com o resultado do pedido. */
async function emTransacao(modo, fn) {
  const db = await abrirBanco();
  try {
    return await new Promise((resolve, reject) => {
      const transacao = db.transaction(LOJA, modo);
      const pedido = fn(transacao.objectStore(LOJA));
      transacao.oncomplete = () => resolve(pedido?.result);
      transacao.onerror = () => reject(transacao.error || new Error("Falha no IndexedDB."));
    });
  } finally {
    db.close();
  }
}

let sequencia = 0;

/** Salva uma memória (deduplica por texto, respeitando o limite global). */
export async function salvarMemoria(memoria) {
  const [item] = normalizarMemorias([memoria]);
  if (!item) throw new Error("Memória vazia ou inválida.");
  const existentes = normalizarMemorias(await listarMemorias());
  const igual = existentes.find((m) => m.texto.toLowerCase() === item.texto.toLowerCase());
  if (igual) return { adicionada: false, motivo: "já existe", memoria: igual };
  sequencia += 1;
  const registro = {
    ...item,
    id: `mem-${Date.now().toString(36)}-${sequencia}`,
    criadoEm: new Date().toISOString(),
  };
  if (existentes.length + 1 > LIMITE_MEMORIAS) {
    // Descarta as mais antigas para abrir espaço (FIFO).
    const paraRemover = existentes.slice(0, existentes.length + 1 - LIMITE_MEMORIAS);
    for (const antiga of paraRemover) await emTransacao("readwrite", (store) => store.delete(antiga.id));
  }
  await emTransacao("readwrite", (store) => store.put(registro));
  return { adicionada: true, memoria: registro };
}

/** Lista todas as memórias normalizadas (mais novas por último). */
export async function listarMemorias() {
  const tudo = (await emTransacao("readonly", (store) => store.getAll())) || [];
  return normalizarMemorias(tudo.sort((a, b) => String(a.criadoEm || "").localeCompare(String(b.criadoEm || ""))));
}

/** Remove uma memória por id. */
export async function apagarMemoria(id) {
  await emTransacao("readwrite", (store) => store.delete(String(id)));
  return { ok: true };
}

/** Atualiza campos de uma memória existente (ex.: vetor de embedding). */
export async function atualizarMemoria(id, campos) {
  const atual = (await emTransacao("readonly", (store) => store.get(String(id)))) || null;
  if (!atual) return { ok: false, motivo: "não encontrada" };
  await emTransacao("readwrite", (store) => store.put({ ...atual, ...campos, id: String(id) }));
  return { ok: true };
}

/** Conta memórias sem carregar tudo (para Gatilho automático de consolidação). */
export async function contarMemorias() {
  return emTransacao("readonly", (store) => store.count()) || 0;
}

/** Apaga o acervo inteiro. */
export async function limparMemorias() {
  await emTransacao("readwrite", (store) => store.clear());
  return { ok: true };
}

/**
 * Busca as k memórias mais úteis para a consulta: semântica (vetor da
 * consulta, se houver) + palavras. Sem vetor, cai para palavras com limiar.
 */
export async function buscarMemorias(termo, { vetor = null, k = 5, limiar = 0.15 } = {}) {
  const todas = normalizarMemorias(await listarMemorias());
  if (!termo && !vetor) return todas.slice(-k).map((m) => ({ ...m, pontuacao: 0 }));
  const pontuadas = todas
    .map((m) => ({ ...m, ...pontuarMemoria(m, { termo, vetor }) }))
    .filter((m) => m.total >= limiar)
    .sort((a, b) => b.total - a.total);
  return pontuadas.slice(0, k);
}
