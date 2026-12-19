import test from "node:test";
import assert from "node:assert/strict";
import {
  montarPromptDecisao, lerDecisoes, deveSalvarAutomatico,
  extrairFatosMemoria, cosineSimilaridade, pontuarPalavras, pontuarMemoria,
  montarContextoMemoria, normalizarMemorias, LIMITE_MEMORIAS,
} from "./chat-core.js";

/* ---------- modelo de decisão ---------- */

test("prompt de decisão pede JSON e inclui as sugestões", () => {
  const prompt = montarPromptDecisao(
    [{ nome: "Ver preço", descricao: "extrai preço", exemplo: "1) abrir" }, { nome: "Preencher formulário", descricao: "envia dados", exemplo: "—" }],
    { titulo: "Loja", url: "https://loja.x" },
  );
  assert.match(prompt, /MODELO DE DECISÃO/);
  assert.match(prompt, /Loja/);
  assert.match(prompt, /"decisao":"salvar"/);
  assert.match(prompt, /"indice":0/);
  assert.match(prompt, /"indice":1/);
});

test("lerDecisoes: parse válido, clamp de confiança e padrão perguntar", () => {
  const decisoes = lerDecisoes(
    [
      { indice: 0, decisao: "salvar", confianca: 1.5, motivo: "só leitura" },
      { indice: 1, decisao: "PERGUNTAR" },
      { indice: 7, decisao: "salvar", confianca: 0.9 }, // fora do range: ignorado
      "lixo",
    ],
    3,
  );
  assert.equal(decisoes.length, 3);
  assert.deepEqual(decisoes[0], { indice: 0, decisao: "salvar", confianca: 1, motivo: "só leitura" });
  assert.equal(decisoes[1].decisao, "perguntar");
  assert.match(decisoes[1].motivo, /sem decisão/);
  assert.equal(decisoes[2].decisao, "perguntar");
});

test("deveSalvarAutomatico: só salvar com confiança ≥ limite (falha fechada)", () => {
  assert.equal(deveSalvarAutomatico({ decisao: "salvar", confianca: 0.9 }), true);
  assert.equal(deveSalvarAutomatico({ decisao: "salvar", confianca: 0.6 }), false);
  assert.equal(deveSalvarAutomatico({ decisao: "perguntar", confianca: 0.99 }), false);
  assert.equal(deveSalvarAutomatico(null), false);
  assert.equal(deveSalvarAutomatico(undefined, { limite: 0.5 }), false);
});

/* ---------- memória pura ---------- */

test("extrairFatosMemoria pega dicas de preferência e 'lembre', limita e deduplica", () => {
  const fatos = extrairFatosMemoria(
    "Prefiro respostas curtas. Hoje vai chover. Lembre que meu nome é Ana. Prefiro respostas curtas! Uso Linux.",
  );
  assert.ok(fatos.some((f) => /prefiro respostas curtas/i.test(f)));
  assert.ok(fatos.some((f) => /meu nome é ana/i.test(f)));
  assert.ok(!fatos.some((f) => /chove/i.test(f)), "frase sem gatilho não vira memória");
  assert.ok(fatos.length <= 3);
});

test("cosineSimilaridade e pontuarPalavras", () => {
  assert.ok(Math.abs(cosineSimilaridade([1, 0], [1, 0]) - 1) < 1e-9);
  assert.equal(cosineSimilaridade([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilaridade([1, 2], [1, 2, 3]), 0);
  assert.ok(Math.abs(pontuarPalavras("preço do produto", "Tabela de preço do PRODUTO final") - 1) < 1e-9);
  assert.equal(pontuarPalavras("preço abcxyz", "nada aqui"), 0);
});

test("pontuarMemoria combina vetores e palavras", () => {
  const m = { texto: "prefiro respostas curtas", vetor: [1, 0] };
  const comVetor = pontuarMemoria(m, { termo: "prefiro respostas", vetor: [1, 0] });
  assert.ok(comVetor.total > 0.9, JSON.stringify(comVetor));
  const soPalavras = pontuarMemoria(m, { termo: "prefiro" });
  assert.ok(soPalavras.palavras > 0 && soPalavras.semantica === 0);
  assert.ok(soPalavras.total > 0 && soPalavras.total < 0.5);
});

test("montarContextoMemoria: bloco com marcadores e vazio quando não há nada", () => {
  const bloco = montarContextoMemoria([{ texto: "prefiro respostas curtas" }, { texto: "uso Linux" }]);
  assert.match(bloco, /\[Memória do usuário/);
  assert.match(bloco, /- prefiro respostas curtas\n- uso Linux/);
  assert.equal(montarContextoMemoria([]), "");
});

test("normalizarMemorias: dedup, corta lixo e respeita limite", () => {
  const lista = [
    { texto: "uso Linux", id: "a", criadoEm: "2026-01-01" },
    { texto: "USO LINUX", id: "b", criadoEm: "2026-01-02" },
    { texto: "", id: "c" },
    null,
  ];
  const out = normalizarMemorias(lista);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, "a");
  assert.equal(normalizarMemorias(new Array(LIMITE_MEMORIAS + 10).fill(undefined).map((_, i) => ({ texto: "memoria numero " + i, id: "i" + i }))).length, LIMITE_MEMORIAS);
});
