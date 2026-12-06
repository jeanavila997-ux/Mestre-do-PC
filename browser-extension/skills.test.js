import test from "node:test";
import assert from "node:assert/strict";
import { escolherContextoHabilidade, habilidadeMarkdown } from "./tools-core.js";
import {
  CHAVE_HABILIDADES, extrairJson, montarPromptContextoHabilidade, validarHabilidades,
} from "./chat-core.js";

/* ---------- escolherContextoHabilidade ---------- */

test("contexto: página JSON pura vira formato json", () => {
  const escolha = escolherContextoHabilidade(
    { text: '{"titulo":"x","itens":[1,2]}', contentType: "application/json" },
    {},
  );
  assert.equal(escolha.ok, true);
  assert.equal(escolha.formato, "json");
  assert.match(escolha.contexto, /"itens"/);
});

test("contexto: página comum usa o Markdown convertido", () => {
  const escolha = escolherContextoHabilidade(
    { text: "Tabela de preços do site", contentType: "text/html" },
    { markdownDoc: "# Tabela\n\n- item 1\n- item 2" },
  );
  assert.equal(escolha.ok, true);
  assert.equal(escolha.formato, "markdown");
  assert.match(escolha.contexto, /item 2/);
});

test("contexto: JSON inválido vira erro claro, mas Markdown disponível venceu antes…", () => {
  // JSON inválido + sem markdown: erro explicando
  const semDoc = escolherContextoHabilidade({ text: '{"a":', contentType: "application/json" }, {});
  assert.equal(semDoc.ok, false);
  assert.match(semDoc.motivo, /inv/i);
  // …mas se o Markdown já foi gerado, ele é usado como contexto
  const comDoc = escolherContextoHabilidade(
    { text: '{"a":', contentType: "application/json" },
    { markdownDoc: "# Página" },
  );
  assert.equal(comDoc.ok, true);
  assert.equal(comDoc.formato, "markdown");
});

test("contexto: nada útil => erro", () => {
  const escolha = escolherContextoHabilidade({ text: "", contentType: "" }, {});
  assert.equal(escolha.ok, false);
  assert.equal(escolha.contexto, "");
});

/* ---------- prompt e parse ---------- */

test("prompt do contexto inclui formato, título, url e trunca o corpo", () => {
  const prompt = montarPromptContextoHabilidade({
    titulo: "Docs",
    url: "https://exemplo.com/docs",
    formato: "json",
    contexto: "x".repeat(9000),
    maxChars: 200,
  });
  assert.match(prompt, /JSON extraído da página/);
  assert.match(prompt, /Docs/);
  assert.match(prompt, /exemplo\.com/);
  const corpo = prompt.split("\n").find((l) => l.startsWith("xxx"));
  assert.equal(corpo.length, 200);

  const promptMd = montarPromptContextoHabilidade({ formato: "markdown", contexto: "# oi" });
  assert.match(promptMd, /conteúdo em Markdown da página/);
  assert.match(promptMd, /trechos reais do Markdown/);
});

test("fluxo completo: resposta da IA com fences é parseada e normalizada", () => {
  const resposta = '```json\n[{"name":"Ver preço","description":"extrai o preço","input":"nenhum","example":"1) abrir 2) extrair"}]\n```';
  const leitura = extrairJson(resposta);
  assert.equal(leitura.ok, true);
  const [h] = validarHabilidades(leitura.valor);
  assert.equal(h.nome, "Ver preço");
  assert.equal(h.descricao, "extrai o preço");
  assert.equal(h.exemplo, "1) abrir 2) extrair");
});

test("acervo: chave única compartilhada entre chat e Ferramentas", () => {
  assert.equal(CHAVE_HABILIDADES, "chatSkills");
});

/* ---------- habilidadeMarkdown ---------- */

test("SKILL.md tem front-matter com nome e descrição sem quebra de linha", () => {
  const md = habilidadeMarkdown(
    { nome: "Copiar tabela", descricao: "linha 1\nlinha 2", entrada: "nenhuma", exemplo: "clique aqui", origem: "https://x.y" },
    { criadoEm: "2026-01-01T00:00:00Z" },
  );
  assert.match(md, /^---\nname: Copiar tabela\n/);
  assert.match(md, /description: linha 1 linha 2\n/);
  assert.match(md, /## Passos/);
  assert.match(md, /clique aqui/);
});
