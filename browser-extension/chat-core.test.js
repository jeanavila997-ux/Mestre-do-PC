import test from "node:test";
import assert from "node:assert/strict";
import {
  limparTexto, criarMensagem, normalizarHistorico, historicoParaModelo,
  tituloDaConversa, blocosDeTexto, extrairJson, validarHabilidades,
  montarPromptHabilidades, LIMITE_TEXTO, LIMITE_SALVO,
} from "./chat-core.js";

test("mensagens: limpa texto, valida papel e recusa vazio", () => {
  assert.equal(limparTexto("  oi\r\nmundo  "), "oi\nmundo");
  assert.throws(() => criarMensagem("system", "x"), /Papel inválido/);
  assert.throws(() => criarMensagem("user", "   "), /Escreva uma mensagem/);
  assert.deepEqual(criarMensagem("user", " oi "), { role: "user", content: "oi" });
  assert.equal(limparTexto("a".repeat(LIMITE_TEXTO + 50)).length, LIMITE_TEXTO);
});

test("normalizarHistorico descarta lixo do storage e mantém papeis válidos", () => {
  const salvo = [
    { role: "user", content: "a" },
    { role: "system", content: "ignore" },
    { role: "assistant", content: "b" },
    { role: "assistant", content: "   " },
    null,
    "texto solto",
  ];
  assert.deepEqual(normalizarHistorico(salvo), [
    { role: "user", content: "a" },
    { role: "assistant", content: "b" },
  ]);
  assert.deepEqual(normalizarHistorico(undefined), []);
  const grande = Array.from({ length: LIMITE_SALVO + 10 }, (_, i) => ({ role: "user", content: String(i) }));
  assert.equal(normalizarHistorico(grande).length, LIMITE_SALVO);
});

test("historicoParaModelo corta a janela e descarta assistente solto no início", () => {
  const conversa = [
    { role: "user", content: "1" },
    { role: "assistant", content: "2" },
    { role: "user", content: "3" },
    { role: "assistant", content: "4" },
    { role: "user", content: "5" },
  ];
  // Janela de 2 = [assistant 4, user 5] -> o assistente inicial sai.
  assert.deepEqual(historicoParaModelo(conversa, 2).map((m) => m.content), ["5"]);
  assert.deepEqual(historicoParaModelo(conversa, 3).map((m) => m.content), ["3", "4", "5"]);
  assert.deepEqual(historicoParaModelo(conversa, 24).map((m) => m.content), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(historicoParaModelo([], 5), []);
});

test("tituloDaConversa usa a primeira pergunta e encurta", () => {
  assert.equal(tituloDaConversa([]), "Conversa nova");
  assert.equal(tituloDaConversa([{ role: "assistant", content: "oi" }]), "Conversa nova");
  assert.equal(
    tituloDaConversa([{ role: "user", content: "  Como   faço\n um backup?  " }]),
    "Como faço um backup?",
  );
  const longo = tituloDaConversa([{ role: "user", content: "x".repeat(80) }]);
  assert.equal(longo.length, 42);
  assert.ok(longo.endsWith("…"));
});

test("blocosDeTexto separa cercas de código sem gerar HTML", () => {
  const texto = "Antes\n```js\nconsole.log('<b>x</b>')\n```\nDepois";
  const blocos = blocosDeTexto(texto);
  assert.deepEqual(blocos.map((b) => b.tipo), ["texto", "codigo", "texto"]);
  assert.equal(blocos[1].linguagem, "js");
  assert.equal(blocos[1].conteudo, "console.log('<b>x</b>')");
  assert.equal(blocos[0].conteudo, "Antes\n");
  assert.equal(blocos[2].conteudo, "\nDepois");

  assert.deepEqual(blocosDeTexto(""), []);
  assert.deepEqual(blocosDeTexto("  \n "), []);
  assert.deepEqual(blocosDeTexto("```\nso codigo\n```"), [{ tipo: "codigo", linguagem: "", conteudo: "so codigo" }]);
});

test("extrairJson aceita JSON puro, com cerca e com texto em volta", () => {
  assert.deepEqual(extrairJson('[{"a":1}]'), { ok: true, valor: [{ a: 1 }], erro: "" });
  assert.equal(extrairJson("```json\n{\"a\":2}\n```").valor.a, 2);
  assert.equal(extrairJson("Segue a sugestão:\n[{\"b\":3}]\nQualquer coisa.").valor[0].b, 3);
  assert.equal(extrairJson("{\"habilidades\":[{\"nome\":\"x\"}]}").valor.habilidades[0].nome, "x");
  assert.equal(extrairJson("nada de json aqui").ok, false);
  assert.equal(extrairJson("").ok, false);
});

test("validarHabilidades normaliza campos, limita a 6 e descarta inválidas", () => {
  const lista = validarHabilidades([
    { nome: " Monitorar preço ", descricao: "Avisa quando cair", entrada: "URL", exemplo: "1. abrir 2. comparar" },
    { name: "Usar acentos", description: "Aceita chaves em inglês" },
    { nome: "   " },
    null,
    "texto",
  ]);
  assert.equal(lista.length, 2);
  assert.deepEqual(lista[0], {
    nome: "Monitorar preço", descricao: "Avisa quando cair", entrada: "URL", exemplo: "1. abrir 2. comparar",
  });
  assert.equal(lista[1].nome, "Usar acentos");

  const muitas = Array.from({ length: 12 }, (_, i) => ({ nome: `h${i}` }));
  assert.equal(validarHabilidades(muitas).length, 6);
  assert.deepEqual(validarHabilidades({}), []);
  assert.deepEqual(validarHabilidades([{ nome: "x".repeat(200) }])[0].nome.length, 80);
});

test("montarPromptHabilidades inclui título, URL e JSON truncado", () => {
  const prompt = montarPromptHabilidades({ titulo: "Loja X", url: "https://x.test/p", json: "{\"a\":1}", maxChars: 200 });
  assert.match(prompt, /Loja X/);
  assert.match(prompt, /https:\/\/x\.test\/p/);
  assert.match(prompt, /\{"a":1\}/);
  assert.match(prompt, /SOMENTE com JSON válido/);
  assert.match(prompt, /\[\{"nome"/);
  const grande = montarPromptHabilidades({ titulo: "t", url: "u", json: "z".repeat(5000), maxChars: 300 });
  assert.ok(grande.length < 1400);
});
