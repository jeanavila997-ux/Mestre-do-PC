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
  const agora = new Date().toISOString();
  const registro = {
    ...item,
    id: `mem-${Date.now().toString(36)}-${sequencia}`,
    criadoEm: agora,
    // Cache local sincronizável: o desktop é a fonte da verdade, mas o registro
    // criado no navegador sobe na próxima sincronização (dirty=true).
    source: "browser-extension",
    updatedAt: agora,
    version: 1,
    dirty: true,
  };
  if (existentes.length + 1 > LIMITE_MEMORIAS) {
    // Descarta as mais antigas para abrir espaço (FIFO) — exceto registros do desktop.
    const descartaveis = existentes.filter((m) => m.source !== "desktop" && m.source !== "mestre");
    const paraRemover = descartaveis.slice(0, Math.max(0, existentes.length + 1 - LIMITE_MEMORIAS));
    for (const antiga of paraRemover) await emTransacao("readwrite", (store) => store.delete(antiga.id));
  }
  await emTransacao("readwrite", (store) => store.put(registro));
  return { adicionada: true, memoria: registro };
}

/** Lista todas as memórias normalizadas (mais novas por último). */
export async function listarMemorias() {
  const tudo = (await emTransacao("readonly", (store) => store.getAll())) || [];
  // Tomstones de sincronização não aparecem na lista nem na busca.
  const ativas = tudo.filter((m) => m && m.status !== "deleted" && !m.deletedAt);
  return normalizarMemorias(ativas.sort((a, b) => String(a.criadoEm || "").localeCompare(String(b.criadoEm || ""))));
}

/** Remove uma memória por id (marca tomstone para propagar a exclusão ao desktop). */
export async function apagarMemoria(id) {
  const atual = (await emTransacao("readonly", (store) => store.get(String(id)))) || null;
  if (!atual) return { ok: true };
  const agora = new Date().toISOString();
  // Tombstone: sobe na próxima sincronização e o launcher apaga na fonte da
  // verdade (desktop), que resolve conflitos por updatedAt.
  await emTransacao("readwrite", (store) => store.put({
    ...atual, status: "deleted", deletedAt: agora, updatedAt: agora,
    version: (Number(atual.version) || 1) + 1, dirty: true,
  }));
  return { ok: true };
}

/** Atualiza campos de uma memória existente (ex.: vetor de embedding). */
export async function atualizarMemoria(id, campos) {
  const atual = (await emTransacao("readonly", (store) => store.get(String(id)))) || null;
  if (!atual) return { ok: false, motivo: "não encontrada" };
  await emTransacao("readwrite", (store) => store.put({ ...atual, ...campos, id: String(id) }));
  return { ok: true };
}

/** Conta memórias ativas (tombstones de sincronização não contam). */
export async function contarMemorias() {
  const tudo = (await emTransacao("readonly", (store) => store.getAll())) || [];
  return tudo.filter((m) => m && m.status !== "deleted" && !m.deletedAt).length;
}

/** Apaga o acervo inteiro. */
export async function limparMemorias() {
  await emTransacao("readwrite", (store) => store.clear());
  return { ok: true };
}

/* ---------- Sincronização com o desktop (fonte da verdade) ---------- */

/** Registros brutos do IndexedDB (inclui tombstones pendentes de envio). */
export async function listarRegistrosBrutos() {
  return (await emTransacao("readonly", (store) => store.getAll())) || [];
}

/** Converte registros locais sujos em payload de POST /memories/sync. */
export function montarPayloadSync(registros) {
  const agora = new Date().toISOString();
  return (Array.isArray(registros) ? registros : [])
    .filter((m) => m && m.dirty === true)
    .map((m) => {
      const deleted = m.status === "deleted" || Boolean(m.deletedAt);
      const texto = String(m.texto || "").trim();
      return {
        id: String(m.id),
        externalId: String(m.externalId || m.id),
        title: String(m.titulo || texto.split(/[.!?\n]/)[0] || "Sem título").slice(0, 200),
        content: deleted ? (texto || "(memória excluída)") : texto,
        type: m.type || "note",
        scope: m.scope === "global" ? "global" : "user",
        importance: Math.min(5, Math.max(1, Number(m.importance) || 3)),
        source: "browser-extension",
        status: deleted ? "deleted" : "active",
        createdAt: m.criadoEm || agora,
        updatedAt: m.updatedAt || m.criadoEm || agora,
        ...(deleted ? { deletedAt: m.deletedAt || m.updatedAt || agora } : {}),
        version: Math.max(1, Math.trunc(Number(m.version) || 1)),
      };
    })
    .filter((m) => m.status === "deleted" || m.content);
}

/** Aplica memórias do desktop no cache local (respeita updatedAt e tombstones). */
export async function aplicarMemoriasDoDesktop(memorias) {
  const lista = Array.isArray(memorias) ? memorias : [];
  const brutos = await listarRegistrosBrutos();
  const porId = new Map();
  const porExternal = new Map();
  for (const m of brutos) {
    porId.set(String(m.id), m);
    if (m.externalId) porExternal.set(String(m.externalId), m);
  }
  let aplicadas = 0;
  for (const m of lista) {
    if (!m || typeof m !== "object") continue;
    const id = String(m.externalId || m.id || "").trim();
    if (!id) continue;
    const existente = porId.get(String(m.id)) || porExternal.get(id) || null;
    const incomingMs = Date.parse(m.updatedAt || "") || 0;
    const localMs = Date.parse(existente?.updatedAt || "") || 0;
    const deleted = m.status === "deleted" || Boolean(m.deletedAt);
    // Alteração local mais nova e ainda não enviada prevalece neste ciclo.
    if (existente?.dirty === true && localMs > incomingMs) continue;
    if (deleted) {
      if (existente) {
        await emTransacao("readwrite", (store) => store.delete(String(existente.id)));
        aplicadas += 1;
      }
      continue;
    }
    const texto = String(m.content || m.texto || "").trim().slice(0, 500);
    if (!texto) continue;
    const mesmoTexto = existente && String(existente.texto || "") === texto;
    const registro = {
      id: String(existente?.id || m.id || id),
      externalId: id,
      texto,
      titulo: String(m.title || "").slice(0, 200),
      origem: String(m.source || "desktop").slice(0, 300),
      criadoEm: String(m.createdAt || m.criadoEm || new Date().toISOString()),
      updatedAt: String(m.updatedAt || new Date().toISOString()),
      version: Math.max(1, Math.trunc(Number(m.version) || 1)),
      source: "desktop",
      scope: m.scope === "global" ? "global" : "user",
      type: m.type || "note",
      importance: Number(m.importance) || 3,
      ...(mesmoTexto && Array.isArray(existente.vetor) ? { vetor: existente.vetor } : {}),
      dirty: false,
      synced: true,
    };
    await emTransacao("readwrite", (store) => store.put(registro));
    porId.set(registro.id, registro);
    porExternal.set(id, registro);
    aplicadas += 1;
  }
  return { aplicadas };
}

/** Marca registros enviados como sincronizados e remove tombstones já enviados. */
export async function marcarSincronizadas(ids) {
  const alvos = new Set((Array.isArray(ids) ? ids : []).map(String));
  if (!alvos.size) return { marcadas: 0 };
  let marcadas = 0;
  for (const m of await listarRegistrosBrutos()) {
    if (!m || !alvos.has(String(m.id))) continue;
    if (m.status === "deleted" || m.deletedAt) {
      await emTransacao("readwrite", (store) => store.delete(String(m.id)));
    } else {
      await emTransacao("readwrite", (store) => store.put({ ...m, dirty: false, synced: true }));
    }
    marcadas += 1;
  }
  return { marcadas };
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
