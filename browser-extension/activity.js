/**
 * Log de atividade da extensão com fila offline.
 *
 * Toda ação relevante (abrir painel, instalar modelo, UAC, sync de memória)
 * vira uma linha de metadados — nunca token, chave nem conteúdo de página.
 * Se o launcher estiver offline, a entrada fica em chrome.storage.local
 * (mestreActivityQueue) e é reenviada no próximo flush.
 */

export const FILA_ATIVIDADE = "mestreActivityQueue";
export const MAX_FILA = 200;

function limpar(value, max) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const CHAVE_SECRETA = /(token|senha|password|secret|apikey|api_key|authorization|cookie|session|chave)/i;
const VALOR_SECRETO = [
  /\bsk-[A-Za-z0-9_-]{8,}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{10,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b[a-f0-9]{32,}\b/gi,
];

function limparDetalhes(value, profundidade = 0) {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") {
    let texto = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").slice(0, 400);
    for (const re of VALOR_SECRETO) texto = texto.replace(re, "[REDACTED]");
    return texto;
  }
  if (profundidade >= 2) return undefined;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => limparDetalhes(item, profundidade + 1)).filter((item) => item !== undefined);
  }
  if (typeof value === "object") {
    const out = {};
    for (const [chave, item] of Object.entries(value).slice(0, 30)) {
      if (CHAVE_SECRETA.test(chave)) { out[limpar(chave, 60) || "campo"] = "[REDACTED]"; continue; }
      const limpo = limparDetalhes(item, profundidade + 1);
      if (limpo !== undefined) out[limpar(chave, 60) || "campo"] = limpo;
    }
    return out;
  }
  return undefined;
}

/** Monta uma entrada de atividade sanitizada (função pura). */
export function criarEntradaAtividade(input = {}) {
  const entrada = {
    id: limpar(input.id, 80) || `ext_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
    timestamp: new Date().toISOString(),
    source: limpar(input.source || "browser-extension", 40) || "browser-extension",
    action: limpar(input.action || "acao", 60) || "acao",
    target: limpar(input.target, 200),
    status: limpar(input.status || "ok", 30) || "ok",
  };
  const duracao = Number(input.durationMs);
  if (Number.isFinite(duracao) && duracao >= 0) entrada.durationMs = Math.round(duracao);
  if (input.jobId) entrada.jobId = limpar(input.jobId, 80);
  if (input.correlationId) entrada.correlationId = limpar(input.correlationId, 80);
  if (input.details && typeof input.details === "object" && !Array.isArray(input.details)) {
    const detalhes = limparDetalhes(input.details);
    if (detalhes && Object.keys(detalhes).length) {
      const serializado = JSON.stringify(detalhes);
      entrada.details = serializado.length > 1200
        ? { truncado: true, amostra: serializado.slice(0, 1100) }
        : detalhes;
    }
  }
  return entrada;
}

function storage() {
  return globalThis.chrome?.storage?.local || null;
}

/** Lê a fila offline. */
export async function lerFilaAtividade() {
  const area = storage();
  if (!area) return [];
  try {
    const dados = await area.get(FILA_ATIVIDADE);
    return Array.isArray(dados?.[FILA_ATIVIDADE]) ? dados[FILA_ATIVIDADE] : [];
  } catch {
    return [];
  }
}

/** Enfileira uma entrada (mantém as mais recentes até MAX_FILA). */
export async function enfileirarAtividade(entrada) {
  const area = storage();
  if (!area) return false;
  const fila = await lerFilaAtividade();
  fila.push(entrada);
  const cortada = fila.slice(-MAX_FILA);
  try {
    await area.set({ [FILA_ATIVIDADE]: cortada });
    return true;
  } catch {
    return false;
  }
}

/** Envia a fila offline com sendFn(entrada) -> Promise<boolean>. */
export async function esvaziarFilaAtividade(sendFn, { max = 20 } = {}) {
  const area = storage();
  if (!area || typeof sendFn !== "function") return { enviadas: 0, restantes: 0 };
  const fila = await lerFilaAtividade();
  if (!fila.length) return { enviadas: 0, restantes: 0 };
  let enviadas = 0;
  const restantes = [];
  for (let i = 0; i < fila.length; i += 1) {
    const entrada = fila[i];
    if (i < max) {
      let ok = false;
      try { ok = await sendFn(entrada); } catch { ok = false; }
      if (ok) { enviadas += 1; continue; }
    }
    restantes.push(entrada);
  }
  try { await area.set({ [FILA_ATIVIDADE]: restantes.slice(-MAX_FILA) }); } catch { /* quota */ }
  return { enviadas, restantes: restantes.length };
}
