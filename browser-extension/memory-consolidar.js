/**
 * Consolidação da memória com DOIS MODELOS INDEPENDENTES, de forma automática:
 *
 *   Modelo 1 (embeddings) — lê a memória TOTAL, gera vetores e agrupa o que é
 *                           semanticamente igual (interpretação).
 *   Modelo 2 (resumo/decisão) — decide e compacta cada grupo em um fato curto.
 *
 *   Saída: responde em arquivos — relatório .md (baixável) + o fato compacto
 *          persistido no arquivo da memória do Mestre (/memories/create) —
 *          e reduz o peso das memórias (compactação substitui as verbosas).
 *
 * Falha de qualquer modelo não trava o outro: embeddings offline → agrupamento
 * por palavras; resumo falho/perda de informação → grupo fica como está.
 */

import {
  agruparPorSimilaridade, extrairJson, lerResumoMemoria, montarRelatorioConsolidacao,
  montarPromptResumoMemoria, vetorMedio,
} from "./chat-core.js";
import {
  apagarMemoria, atualizarMemoria, listarMemorias, salvarMemoria,
} from "./memory-db.js";
import { decidirComIA, embedTextos, salvarMemoriaMestre } from "./mestre-api.js";

const CHAVE_CONTAGEM = "mestreMemAutoContagem";
const GATILHO_AUTO = 12; // consolida sozinho quando a memória chega a N fatos

/** Conta memórias novas capturadas e dispara a consolidação no gatilho. */
export async function talvezConsolidar({ gatilho = GATILHO_AUTO } = {}) {
  try {
    const config = await obterConfig();
    if (config.memoriaAutoConsolidar === false) return null;
    const atual = (Number(localStorage.getItem(CHAVE_CONTAGEM)) || 0) + 1;
    if (atual < gatilho) {
      localStorage.setItem(CHAVE_CONTAGEM, String(atual));
      return null;
    }
    localStorage.setItem(CHAVE_CONTAGEM, "0");
  } catch {
    /* sem localStorage: consolida sempre que cair aqui */
  }
  try {
    return await consolidarMemoria({ baixarRelatorio: false });
  } catch {
    return null; // nunca bloquear o chat por causa da consolidação
  }
}

/**
 * Executa o pipeline completo dos dois modelos independentes.
 * Devolve { antes, depois, grupos, compactadas, relatorioMd, usouVetores }.
 */
export async function consolidarMemoria() {
  const todas = await listarMemorias();
  if (todas.length < 3) {
    const antes = { quantidade: todas.length, caracteres: todas.reduce((s, m) => s + m.texto.length, 0) };
    const relatorioMd = montarRelatorioConsolidacao({
      antes, depois: antes, grupos: [], compactadas: 0,
      modelos: { embedding: "—", resumo: "—" },
    });
    return { antes, depois: antes, grupos: [], compactadas: 0, relatorioMd, usouVetores: false };
  }

  // ── Modelo 1 (independente): embeddings interpretam a memória total ──
  const usouVetores = await preencherVetores(todas);
  const grupos = agruparPorSimilaridade(todas, { limiar: usouVetores ? 0.72 : 0.55, usarVetores: usouVetores });

  const antes = {
    quantidade: todas.length,
    caracteres: todas.reduce((s, m) => s + m.texto.length, 0),
  };
  const relatoriosGrupos = [];

  // ── Modelo 2 (independente): decide e compacta cada grupo ──
  let compactadas = 0;
  for (const grupo of grupos) {
    if (grupo.length < 2) continue;
    const prompt = montarPromptResumoMemoria(grupo);
    let leitura;
    try {
      const resposta = await decidirComIA(prompt);
      const parse = extrairJson(resposta);
      leitura = parse.ok ? lerResumoMemoria(parse.valor) : { ok: false, resumo: "", perdeu: true };
    } catch {
      leitura = { ok: false, resumo: "", perdeu: true }; // modelo resumo offline: não toca no grupo
    }
    if (!leitura.ok) {
      relatoriosGrupos.push({ de: grupo.length, resumo: "", descricao: `mantidas sem compactar (${grupo.length})` });
      continue;
    }
    const vetoresDoGrupo = grupo.map((m) => m.vetor).filter(Boolean);
    const novoVetor = vetoresDoGrupo.length === grupo.length ? vetorMedio(vetoresDoGrupo) : null;
    let salvo = false;
    for (const m of grupo) await apagarMemoria(m.id);
    if (usouVetores && novoVetor) {
      try {
        const r = await salvarMemoria({ texto: leitura.resumo, origem: "compactado", vetor: novoVetor });
        salvo = r.adicionada !== false;
      } catch { salvo = false; }
    } else {
      try {
        const r = await salvarMemoria({ texto: leitura.resumo, origem: "compactado" });
        salvo = r.adicionada !== false;
      } catch { salvo = false; }
    }
    if (salvo) compactadas += grupo.length;
    relatoriosGrupos.push({ de: grupo.length, resumo: leitura.resumo });
  }

  const depois = await listarMemorias();
  const pesoDepois = {
    quantidade: depois.length,
    caracteres: depois.reduce((s, m) => s + m.texto.length, 0),
  };

  // ── Responde em arquivos: relatório .md + fato compacto no arquivo do Mestre ──
  const settings = await obterConfig();
  const relatorioMd = montarRelatorioConsolidacao({
    antes,
    depois: pesoDepois,
    grupos: relatoriosGrupos,
    compactadas,
    modelos: {
      embedding: usouVetores ? settings.embeddingModel || "nomic-embed-text" : "palavras (fallback)",
      resumo: settings.decisionModel || settings.analysisModel || "padrão",
    },
  });
  if (compactadas > 0) {
    try {
      await salvarMemoriaMestre(
        `Consolidação de memória (${new Date().toISOString()}): ${compactadas} memória(s) compactada(s); peso ${antes.caracteres}→${pesoDepois.caracteres} caracteres.`,
      );
    } catch { /* Mestre offline: o arquivo do relatório no navegador segue valendo */ }
  }

  return { antes, depois: pesoDepois, grupos: relatoriosGrupos, compactadas, relatorioMd, usouVetores };
}

/** Complementa memórias sem vetor (modelo 1, automático e independente). */
async function preencherVetores(todas) {
  const faltando = todas.filter((m) => !m.vetor);
  if (!faltando.length) return true;
  try {
    const vetores = await embedTextos(faltando.map((m) => m.texto));
    for (let i = 0; i < faltando.length; i += 1) {
      if (Array.isArray(vetores[i])) await atualizarMemoria(faltando[i].id, { vetor: vetores[i] });
    }
    return true;
  } catch {
    return false; // embeddings offline: agrupamento por palavras
  }
}

async function obterConfig() {
  try {
    const { getSettings } = await import("./settings.js");
    return await getSettings();
  } catch {
    return {};
  }
}
