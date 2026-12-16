import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMarkdown,
  markdownFilename,
  selectionTextIn,
  loadChatFavorites,
  toggleChatFavorite,
  isChatFavorite,
  attachMessageActions,
} from "../../v10/chat-integrado/chat-actions.js";

test("buildMarkdown gera título, corpo e rodapé com data", () => {
  const md = buildMarkdown({ text: "  resposta curta  ", when: new Date("2026-12-16T12:00:00Z") });
  assert.match(md, /^# Resposta do Mestre do PC\n\nresposta curta\n\n---\n/);
  assert.match(md, /Salvo do chat em 2026-12-16T12:00:00\.000Z/);
});

test("markdownFilename usa carimbo local rolável", () => {
  assert.match(markdownFilename(new Date(2026, 11, 16, 9, 5, 3)), /^resposta-20261216-090503\.md$/);
});

test("selectionTextIn só aceita seleção dentro da mensagem", () => {
  const inside = { id: "inside" };
  const container = { contains: (n) => n === inside };
  assert.equal(selectionTextIn(container, { anchorNode: inside, toString: () => " trecho " }), "trecho");
  assert.equal(selectionTextIn(container, { anchorNode: { id: "fora" }, toString: () => "trecho" }), "");
  assert.equal(selectionTextIn(container, null), "");
  assert.equal(selectionTextIn(null, { anchorNode: inside, toString: () => "x" }), "");
});

test("favoritos do chat alternam e persistem (local)", () => {
  const values = new Map();
  const storage = { getItem: (k) => values.get(k) || null, setItem: (k, v) => values.set(k, v) };
  assert.equal(isChatFavorite("abc", storage), false);
  assert.equal(toggleChatFavorite("abc", storage), true);
  assert.equal(isChatFavorite("abc", storage), true);
  assert.deepEqual(loadChatFavorites(storage), ["abc"]);
  assert.equal(toggleChatFavorite("abc", storage), false);
  assert.deepEqual(loadChatFavorites(storage), []);
});

test("attachMessageActions ignora container inválido ou texto vazio", () => {
  assert.equal(attachMessageActions(null, "texto"), null);
  assert.equal(attachMessageActions({}, "   "), null);
});
