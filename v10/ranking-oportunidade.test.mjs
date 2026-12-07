import { test } from "node:test";
import assert from "node:assert/strict";
import { CRITERIOS, pontuar, ranquear } from "./ranking-oportunidade.js";

const base = { dor: 5, monetizacao: 5, brecha: 5, mvp: 5 };

test("pesos somam 1", () => {
  const soma = Object.values(CRITERIOS).reduce((s, c) => s + c.peso, 0);
  assert.equal(Math.round(soma * 100) / 100, 1);
});

test("nota máxima e mínima", () => {
  assert.equal(pontuar({ nome: "a", dor: 10, monetizacao: 10, brecha: 10, mvp: 10 }).nota, 10);
  assert.equal(pontuar({ nome: "a", dor: 0, monetizacao: 0, brecha: 0, mvp: 0 }).nota, 0);
});

test("média ponderada conhecida", () => {
  // 8*0.3 + 6*0.3 + 4*0.25 + 2*0.15 = 5.5
  assert.equal(pontuar({ nome: "x", dor: 8, monetizacao: 6, brecha: 4, mvp: 2 }).nota, 5.5);
});

test("rejeita critério ausente, fora do intervalo ou não numérico", () => {
  assert.throws(() => pontuar({ nome: "x", dor: 5, monetizacao: 5, brecha: 5 }), /mvp/);
  assert.throws(() => pontuar({ nome: "x", ...base, dor: 11 }), /dor/);
  assert.throws(() => pontuar({ nome: "x", ...base, dor: "7" }), /dor/);
  assert.throws(() => pontuar({ nome: "x", ...base, dor: NaN }), /dor/);
});

test("rejeita nome vazio", () => {
  assert.throws(() => pontuar({ nome: "  ", ...base }), /nome/);
});

test("ranquear ordena por nota, desempata por nome e respeita top", () => {
  const r = ranquear(
    [
      { nome: "Zeta", ...base },
      { nome: "Alfa", ...base },
      { nome: "Beta", dor: 9, monetizacao: 9, brecha: 9, mvp: 9 },
    ],
    { top: 2 },
  );
  assert.deepEqual(r.map((x) => x.nome), ["Beta", "Alfa"]);
});

test("cada critério traz peso, contribuição e justificativa", () => {
  const p = pontuar({ nome: "x", ...base, justificativas: { dor: "muitos usuários" } });
  assert.equal(p.detalhes.length, 4);
  assert.equal(p.detalhes[0].justificativa, "muitos usuários");
  assert.equal(p.detalhes[1].justificativa, "");
  assert.ok(p.detalhes.every((d) => typeof d.contribuicao === "number"));
});

test("rejeita lista vazia e top inválido", () => {
  assert.throws(() => ranquear([]), /ao menos/);
  assert.throws(() => ranquear([{ nome: "x", ...base }], { top: 0 }), /top/);
});
