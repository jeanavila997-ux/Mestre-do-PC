import test from "node:test";
import assert from "node:assert/strict";
import {
  agruparPorSimilaridade, extrairJson, jaccard, lerResumoMemoria,
  montarPromptResumoMemoria, montarRelatorioConsolidacao,
  pesoMemorias, vetorMedio, LIMITE_RESUMO_MEMORIA,
} from "./chat-core.js";

/* ---------- vetores e peso ---------- */

test("vetorMedio: média por dimensão, null em vetores incompatíveis", () => {
  assert.deepEqual(vetorMedio([[2, 4], [0, 2]]), [1, 3]);
  assert.deepEqual(vetorMedio([[1, 2], [1, 2, 3]]), null);
  assert.deepEqual(vetorMedio([]), null);
  assert.equal(vetorMedio(null), null);
});

test("pesoMemorias soma caracteres", () => {
  assert.deepEqual(
    pesoMemorias([{ texto: "ab" }, { texto: "cde" }, { texto: "" }]),
    { quantidade: 3, caracteres: 5 },
  );
  assert.deepEqual(pesoMemorias([]), { quantidade: 0, caracteres: 0 });
});

/* ---------- agrupamento (modelo 1: embeddings; fallback: palavras) ---------- */

test("agruparPorSimilaridade com vetores: 2 clusters distintos", () => {
  const memorias = [
    { id: "a", texto: "prefiro respostas curtas", vetor: [1, 0, 0] },
    { id: "b", texto: "gosto de respostas em resumo", vetor: [0.9, 0.1, 0] },
    { id: "c", texto: "uso Linux no terminal", vetor: [0, 1, 0] },
    { id: "d", texto: "meu sistema é Linux", vetor: [0, 0.95, 0.1] },
  ];
  const grupos = agruparPorSimilaridade(memorias, { limiar: 0.8, usarVetores: true });
  assert.equal(grupos.length, 2);
  assert.deepEqual(grupos[0].map((m) => m.id), ["a", "b"]);
  assert.deepEqual(grupos[1].map((m) => m.id), ["c", "d"]);
});

test("agruparPorSimilaridade sem vetores cai para jaccard", () => {
  const memorias = [
    { id: "a", texto: "prefiro respostas curtas do assistente" },
    { id: "b", texto: "prefiro respostas curtas sempre" },
    { id: "c", texto: "uso o editor vim no terminal" },
  ];
  const grupos = agruparPorSimilaridade(memorias, { limiar: 0.5, usarVetores: false });
  assert.equal(grupos.length, 2);
  assert.ok(grupos.some((g) => g.length === 2));
});

test("jaccard: idêntico = 1, sem interseção = 0", () => {
  assert.equal(jaccard("prefiro respostas curtas", "prefiro respostas curtas"), 1);
  assert.equal(jaccard("preço de arroz", "janela do navegador"), 0);
  assert.equal(jaccard("", "abc def"), 0);
});

/* ---------- modelo 2 (resumo/decisão) ---------- */

test("prompt de resumo pede JSON curto e lista os fatos", () => {
  const prompt = montarPromptResumoMemoria([
    { texto: "prefiro respostas curtas" },
    { texto: "gosto de respostas em resumo" },
  ]);
  assert.match(prompt, /MODELO DE RESUMO/);
  assert.match(prompt, /prefiro respostas curtas/);
  assert.match(prompt, /gosto de respostas em resumo/);
  assert.match(prompt, /"perdeu_informacao"/);
});

test("lerResumoMemoria: aceita ok, recusa vazio e recusa perda de informação", () => {
  assert.deepEqual(
    lerResumoMemoria({ resumo: "prefiro respostas curtas", perdeu_informacao: false }),
    { ok: true, resumo: "prefiro respostas curtas", perdeu: false },
  );
  assert.equal(lerResumoMemoria({ resumo: "" }).ok, false);
  assert.equal(lerResumoMemoria({ resumo: "algo", perdeu_informacao: true }).ok, false);
  assert.equal(lerResumoMemoria(null).ok, false);
  const longo = lerResumoMemoria({ resumo: "x".repeat(LIMITE_RESUMO_MEMORIA + 50) });
  assert.equal(longo.resumo.length, LIMITE_RESUMO_MEMORIA);
});

test("pipeline de resposta da IA: cerca ```json é interpretada", () => {
  const resposta = '```json\n{"resumo":"prefiro respostas curtas","perdeu_informacao":false}\n```';
  const parse = extrairJson(resposta);
  assert.equal(parse.ok, true);
  const leitura = lerResumoMemoria(parse.valor);
  assert.equal(leitura.ok, true);
  assert.equal(leitura.resumo, "prefiro respostas curtas");
});

/* ---------- relatório (o "arquivo" de resposta) ---------- */

test("relatório de consolidação: tabelas, poupança e grupos", () => {
  const md = montarRelatorioConsolidacao({
    quando: "2026-01-01T00:00:00Z",
    grupos: [{ de: 3, resumo: "prefiro respostas curtas" }],
    antes: { quantidade: 6, caracteres: 400 },
    depois: { quantidade: 4, caracteres: 300 },
    compactadas: 3,
    modelos: { embedding: "nomic-embed-text", resumo: "qwen2.5:3b" },
  });
  assert.match(md, /# 🧬 Consolidação de memória/);
  assert.match(md, /poupança de ~25%/);
  assert.match(md, /de 3 memória\(s\) → 1/);
  assert.match(md, /\| caracteres \| 400 \| 300 \|/);
  assert.match(md, /nomic-embed-text/);
  const vazio = montarRelatorioConsolidacao({});
  assert.match(vazio, /nenhum grupo redundante/);
});
