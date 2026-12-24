import test from "node:test";
import assert from "node:assert/strict";
import {
  limparTexto, criarMensagem, normalizarHistorico, historicoParaModelo,
  tituloDaConversa, blocosDeTexto, extrairJson, validarHabilidades,
  montarPromptHabilidades, mesclarHabilidades, normalizarSalvas, perguntaDaHabilidade,
  separarLinhas, deltaDoStream, deltaDoGemini, lerArquivoHabilidades, conversaParaMarkdown,
  LIMITE_TEXTO, LIMITE_SALVO, LIMITE_HABILIDADES_SALVAS,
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

test("habilidades salvas: anota origem, deduplica por nome e limita o acervo", () => {
  const sugeridas = [
    { nome: "Monitorar preço", descricao: "avisa quando cair" },
    { nome: "monitorar PREÇO", descricao: "duplicada com caixa diferente" },
    { nome: "Extrair tabela" },
    { nome: "" },
  ];
  const primeira = mesclarHabilidades([], sugeridas, { origem: "https://loja.test/p/1", agora: "2026-01-01T00:00:00Z" });
  assert.equal(primeira.adicionadas, 2);
  assert.equal(primeira.total, 2);
  assert.equal(primeira.habilidades[0].origem, "https://loja.test/p/1");
  assert.equal(primeira.habilidades[0].criadoEm, "2026-01-01T00:00:00Z");
  assert.ok(primeira.habilidades[0].id);

  const segunda = mesclarHabilidades(primeira.habilidades, sugeridas, { origem: "https://outro.test" });
  assert.equal(segunda.adicionadas, 0, "nomes repetidos não entram de novo");
  assert.equal(segunda.total, 2);

  const muitas = Array.from({ length: LIMITE_HABILIDADES_SALVAS + 5 }, (_, i) => ({ nome: `hab ${i}` }));
  assert.equal(mesclarHabilidades([], muitas).habilidades.length, LIMITE_HABILIDADES_SALVAS);
  assert.deepEqual(normalizarSalvas("lixo"), []);
  assert.equal(normalizarSalvas([{ nome: "x" }, { nome: "X" }]).length, 1);
});

test("perguntaDaHabilidade monta follow-up com nome, objetivo, entrada e exemplo", () => {
  const texto = perguntaDaHabilidade(
    { nome: "Vigiar preço", descricao: "Avisa quando o preço cair", entrada: "URL do produto", exemplo: "1. abrir 2. comparar" },
    { pagina: "https://loja.test/p/1" },
  );
  assert.match(texto, /"Vigiar preço"/);
  assert.match(texto, /na página https:\/\/loja\.test\/p\/1/);
  assert.match(texto, /Objetivo: Avisa quando o preço cair/);
  assert.match(texto, /Entrada necessária: URL do produto/);
  assert.match(texto, /Exemplo de passos: 1\. abrir 2\. comparar/);
  assert.match(perguntaDaHabilidade({}), /sem nome/);
});

test("separarLinhas acumula resto e devolve só linhas completas", () => {
  let parte = separarLinhas("", '{"a":1}\n{"b"');
  assert.deepEqual(parte.linhas, ['{"a":1}']);
  assert.equal(parte.resto, '{"b"');
  parte = separarLinhas(parte.resto, ':2}\r\n\r\n{"c":3}\n');
  assert.deepEqual(parte.linhas, ['{"b":2}', '{"c":3}']);
  assert.equal(parte.resto, "");
});

test("deltaDoStream lê NDJSON do Ollama e SSE do /chat/completions", () => {
  const nd = '{"message":{"role":"assistant","content":"Oi"}}';
  assert.equal(deltaDoStream(nd, "ndjson"), "Oi");
  assert.equal(deltaDoStream('{"response":"texto"}', "ndjson"), "texto");
  assert.equal(deltaDoStream('{"done":true}', "ndjson"), "");
  assert.equal(deltaDoStream("linha inválida", "ndjson"), "");
  assert.equal(deltaDoStream("", "ndjson"), "");

  assert.equal(deltaDoStream('data: {"choices":[{"delta":{"content":"Ol"}}]}', "sse"), "Ol");
  assert.equal(deltaDoStream('data: {"choices":[{"message":{"content":"completo"}}]}', "sse"), "completo");
  assert.equal(deltaDoStream("data: [DONE]", "sse"), "");
  assert.equal(deltaDoStream(": keep-alive", "sse"), "");
  assert.equal(deltaDoStream("event: ping", "sse"), "");
});

test("deltaDoGemini lê SSE do Gemini e responde null em lixo/DONE", () => {
  // Evento válido de uma parte.
  assert.equal(
    deltaDoGemini('data: {"candidates":[{"content":{"parts":[{"text":"Olá"}]}}]}'),
    "Olá",
  );
  // Multi-part no mesmo evento é concatenado.
  assert.equal(
    deltaDoGemini('data: {"candidates":[{"content":{"parts":[{"text":"a"},{"text":"b"},{"outra":"x"}]}}]}'),
    "ab",
  );
  // Evento válido sem texto.
  assert.equal(deltaDoGemini('data: {"candidates":[]}'), "");
  assert.equal(deltaDoGemini('data: {}'), "");

  // Controle e lixo -> null (o chamador pula a linha).
  assert.equal(deltaDoGemini("data: [DONE]"), null);
  assert.equal(deltaDoGemini(""), null);
  assert.equal(deltaDoGemini(": keep-alive"), null);
  assert.equal(deltaDoGemini("event: ping"), null);
  assert.equal(deltaDoGemini("data: {json quebrado"), null);
  assert.equal(deltaDoGemini("data:"), null);
});

test("lerArquivoHabilidades aceita export do acervo e recusa lixo", () => {
  const ok = lerArquivoHabilidades(JSON.stringify({ total: 1, habilidades: [{ nome: "Abrir painel", descricao: "d" }] }));
  assert.equal(ok.ok, true);
  assert.equal(ok.habilidades.length, 1);
  assert.equal(lerArquivoHabilidades('[{"nome":"x"}]').habilidades[0].nome, "x");
  assert.equal(lerArquivoHabilidades("nada").ok, false);
  assert.equal(lerArquivoHabilidades("[]").ok, false);
  assert.match(lerArquivoHabilidades("[]").erro, /nenhuma habilidade/);
});

test("conversaParaMarkdown separa papéis e preserva conteúdo", () => {
  const md = conversaParaMarkdown(
    [{ role: "user", content: "oi" }, { role: "assistant", content: "olá\n```js\n1\n```" }],
    { titulo: "Teste", data: "2026-01-01" },
  );
  assert.match(md, /^# Teste/);
  assert.match(md, /## Você\n\noi/);
  assert.match(md, /## IA\n\nolá/);
  assert.match(md, /```js/);
  assert.ok(md.endsWith("\n"));
  assert.match(conversaParaMarkdown([], { titulo: "vazia" }), /^# vazia/);
});
