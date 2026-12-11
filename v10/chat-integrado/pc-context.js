/**
 * pc-context.js — Contexto vivo do PC e do app para o modelo do chat.
 *
 * Monta um bloco "system" compacto com: estado do launcher (/ping — aberto),
 * métricas do sistema (/status — aberto, mesmo formato do painel via
 * formatSystemStatusPtBr) e resumo da whitelist (/api/pc-context — autorizado).
 *
 * Privacidade: o chamador NÃO deve enviar este bloco a provedores externos
 * (mesma regra das memórias em streamOllamaReply).
 */

import { formatSystemStatusPtBr } from "./system-status-format.js";

const CACHE_TTL = 60_000;
const MAX_CATEGORIAS = 12;

let cache = null;
let cacheAt = 0;
let cacheProm = null;

async function fetchJson(url, options) {
  const resp = await fetch(url, options);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} (${url})`);
  return resp.json();
}

/** Bloco de texto do contexto; null quando tudo falhar (nunca quebra o envio). */
export async function getPcAppBlock({ authedGet }) {
  if (cache && Date.now() - cacheAt < CACHE_TTL) return cache;
  if (cacheProm) return cacheProm;

  cacheProm = (async () => {
    const [launcher, sistema, whitelist] = await Promise.allSettled([
      fetchJson("/ping"),
      fetchJson("/status").then(formatSystemStatusPtBr),
      authedGet("/api/pc-context"),
    ]);

    const linhas = [];
    if (launcher.status === "fulfilled" && launcher.value?.version) {
      linhas.push(
        `App: Mestre do PC — launcher v${launcher.value.version}, estado "${launcher.value.state ?? "idle"}"` +
        `${launcher.value.activeJobs ? ` com ${launcher.value.activeJobs} comando(s) em execução` : ""}.`
      );
    }
    if (sistema.status === "fulfilled" && sistema.value?.disponivel) {
      linhas.push(`PC agora: ${sistema.value.resumo}`);
    }
    if (whitelist.status === "fulfilled" && whitelist.value?.whitelist) {
      const { total, destrutivas, categorias } = whitelist.value.whitelist;
      const nomes = (categorias || []).slice(0, MAX_CATEGORIAS).join(", ");
      if (total) {
        linhas.push(
          `Whitelist: ${total} operações autorizadas (${destrutivas} destrutivas, sempre com confirmação) em ${categorias.length} categorias — ordenadas por uso: ${nomes}.`
        );
      }
    }
    if (!linhas.length) return null;

    linhas.push(
      "Use estes dados como contexto de diagnóstico do PC do JEAN. Se o usuário perguntar como está o sistema, responda com os valores acima em vez de pedir capturas.",
      "Estes valores podem estar até 1 minuto desatualizados; se parecerem essenciais para a resposta, diga que estão em cache."
    );

    cache = `[CONTEXTO AUTOMÁTICO DO PC E DO APP — launcher do Mestre do PC]\n${linhas.join("\n")}`;
    cacheAt = Date.now();
    return cache;
  })();

  try {
    return await cacheProm;
  } catch {
    return null;
  } finally {
    cacheProm = null;
  }
}
