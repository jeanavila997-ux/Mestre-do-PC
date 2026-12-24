import test from "node:test";
import assert from "node:assert/strict";
import {
  TRAD_LIMITE_LOTE, TRAD_PROMPT_SYSTEM,
  deveTraduzirTexto, dividirLotesTraducao, promptLote, mensagensLote, parearTraducao, contagemProgresso,
} from "./traducao-core.js";

test("tradutor: pulo de tags e textos curtos", () => {
  const pular = [
    ["const x = 1;", "SCRIPT"], ["div{color:red}", "STYLE"], ["document", "CODE"],
    ["  ", "P"], ["a", "SPAN"], ["3,90", "SCRIPT"], ["texto", "PRE"],
    ["Preço", "TEXTAREA"], ["ok", "OPTION"], ["Enviar", "BUTTON"],
  ];
  for (const [texto, tag] of pular) assert.equal(deveTraduzirTexto(texto, tag), false, `${tag}: ${texto}`);
  for (const caso of [["Ração para cães", "P"], ["Login", "LABEL"], ["   muito   espaço   ", "DIV"]]) {
    assert.equal(deveTraduzirTexto(caso[0], caso[1]), true, caso.join("/"));
  }
  assert.equal(deveTraduzirTexto(), false);
});

test("tradutor: loteamento respeita o limite e preserva a ordem", () => {
  const linhas = Array.from({ length: 600 }, (_, i) => `Trecho ${i} com um pouco de texto aqui.`);
  const lotes = dividirLotesTraducao(linhas);
  assert.ok(lotes.length > 1, "deve dividir em vários lotes");
  let total = 0;
  lotes.forEach((lote, i) => {
    assert.equal(lote.inicio, total, `lote ${i} começa na linha certa`);
    total += lote.linhas.length;
    const prompt = promptLote(lote, "pt-br");
    assert.ok(prompt.length <= TRAD_LIMITE_LOTE, `prompt do lote ${i} estourou: ${prompt.length}`);
    assert.ok(prompt.length > 0);
  });
  assert.equal(total, linhas.length, "todos os textos entram em algum lote");
  // sem textos → sem lotes
  assert.deepEqual(dividirLotesTraducao([]), []);
});

test("tradutor: loteamento normaliza espaços e o limite pode ser menor", () => {
  const lotes = dividirLotesTraducao(["a\n\nb   c", "   linha   segunda  ", "terceira"]);
  assert.deepEqual(lotes[0].linhas, ["a b c", "linha segunda", "terceira"]);
  const pequenos = dividirLotesTraducao(["aaa", "bbb", "ccc"], 300);
  assert.equal(pequenos.length, 1);
  assert.equal(pequenos[0].inicio, 0);
  const longos = (n) => Array.from({ length: n }, (_, i) => `um texto bem longo ${i + 1} um dois tres`);
  const tresLotes = dividirLotesTraducao(longos(6), 300); // teto tem piso de 200 car. → 5 cabem, a 6a estoura
  assert.ok(tresLotes.length > 1, "limite menor obriga a dividir");
  assert.equal(tresLotes[0].inicio, 0, "cada lote guarda o início");
  // linha maior que o teto segue sozinha, sem quebrar
  const gigante = "x".repeat(200);
  const so = dividirLotesTraducao([gigante, "fim"], 150);
  assert.deepEqual(so.map((l) => l.linhas), [[gigante], ["fim"]]);
});

test("tradutor: prompt e mensagens seguem o formato mestre-chat-lote", () => {
  const lotes = dividirLotesTraducao(["Bom dia", "Tudo bem?"], 5000);
  const prompt = promptLote(lotes[0], "en");
  assert.match(prompt, /^Traduza para en\./);
  assert.match(prompt, /1\. Bom dia\n2\. Tudo bem\?$/);
  const mensagens = mensagensLote(lotes[0], "es");
  assert.equal(mensagens.length, 2);
  assert.equal(mensagens[0].role, "system");
  assert.equal(mensagens[0].content, TRAD_PROMPT_SYSTEM);
  assert.equal(mensagens[1].role, "user");
  assert.match(mensagens[1].content, /1\. Bom dia/);
});

test("tradutor: pareamento por ordem das linhas numeradas", () => {
  assert.deepEqual(
    parearTraducao(["Bom dia", "Tudo bem?"], "1. Good morning\n2. How are you?"),
    ["Good morning", "How are you?"],
  );
  // resposta fora de ordem e com parênteses
  assert.deepEqual(
    parearTraducao(["um", "dois", "tres"], "2) two\n1) one\n3. three"),
    ["one", "two", "three"],
  );
  // linha faltando: mantém a original
  assert.deepEqual(
    parearTraducao(["um", "dois", "tres"], "1. one"),
    ["one", "dois", "tres"],
  );
  // resposta vazia/lixo: tudo original
  assert.deepEqual(parearTraducao(["um", "dois"], "não entendi nada"), ["um", "dois"]);
  assert.deepEqual(parearTraducao(["um", "dois"], ""), ["um", "dois"]);
  // tradução vazia (número puro) cai para o original
  assert.deepEqual(parearTraducao(["42"], "1. "), ["42"]);
  // numeração com 2 dígitos e "N-" também casa
  assert.deepEqual(parearTraducao(["a", "b"], "1- A\n10. B")[0], "A");
});

test("tradutor: contagem de progresso", () => {
  assert.deepEqual(contagemProgresso(3, 12), { feitos: 3, total: 12, pct: 25, texto: "3/12 lote(s)" });
  assert.equal(contagemProgresso(12, 12).pct, 100);
  assert.equal(contagemProgresso(0, 0).pct, 0);
  assert.equal(contagemProgresso(-5, 12).feitos, 0);
  assert.equal(contagemProgresso().texto, "0/0 lote(s)");
});

test("tradutor: limite de lote é 8000 e o prompt system é fixo", () => {
  assert.equal(TRAD_LIMITE_LOTE, 8000);
  assert.match(TRAD_PROMPT_SYSTEM, /mesmo número de linhas numeradas/);
  // um lote de textos curtos nunca passa do limite com o prompt completo
  const linhas = Array.from({ length: 400 }, (_, i) => `linha ${i}`);
  for (const lote of dividirLotesTraducao(linhas)) {
    const mensagens = mensagensLote(lote, "pt-br");
    const tamanho = mensagens.reduce((total, m) => total + m.content.length, 0);
    assert.ok(tamanho <= TRAD_LIMITE_LOTE, `lote com ${tamanho} caracteres`);
  }
});
