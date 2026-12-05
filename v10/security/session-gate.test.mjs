import assert from "node:assert/strict";
import test from "node:test";
import { canBootstrapSession, injectSessionBootstrap, isBrowserDocumentRequest, sameToken, shouldInjectSession } from "./session-gate.js";

test("sameToken compara em tempo constante e rejeita vazio ou tamanho diferente", () => {
  assert.equal(sameToken("abc", "abc"), true);
  assert.equal(sameToken("abc", "abd"), false);
  assert.equal(sameToken("abc", "abcd"), false);
  assert.equal(sameToken("", "abc"), false);
});

test("só navegação de documento recebe o token no HTML", () => {
  const html = "<head><title>x</title></head>";
  assert.equal(isBrowserDocumentRequest({ "sec-fetch-dest": "document", "sec-fetch-mode": "navigate" }), true);
  assert.equal(isBrowserDocumentRequest({}), false);
  const injected = injectSessionBootstrap(html, "a".repeat(32));
  assert.match(injected, /mestre-session-token/);
  assert.match(injected, /session-client\.js/);
});

test("bootstrap exige Sec-Fetch e não aceita Origin sozinho", () => {
  const base = "http://127.0.0.1:7777";
  assert.equal(canBootstrapSession({ origin: base }, base), false);
  assert.equal(canBootstrapSession({ "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", origin: base }, base), true);
  assert.equal(canBootstrapSession({ "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors", origin: base }, base), false);
  assert.equal(canBootstrapSession({ "sec-fetch-site": "none", "sec-fetch-mode": "navigate" }, base), true);
});

test("token só vai no HTML para navegação direta no loopback, da própria origem", () => {
  const base = "http://127.0.0.1:7777";
  const nav = { "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", "sec-fetch-site": "none" };
  assert.equal(shouldInjectSession(nav, base, { directLoopback: true }), true);
  assert.equal(shouldInjectSession({ ...nav, "sec-fetch-site": "same-origin" }, base, { directLoopback: true }), true);
  // túnel/proxy ou socket que não é loopback
  assert.equal(shouldInjectSession(nav, base, { directLoopback: false }), false);
  assert.equal(shouldInjectSession(nav, base), false);
  // navegação vinda de outro site
  assert.equal(shouldInjectSession({ ...nav, "sec-fetch-site": "cross-site" }, base, { directLoopback: true }), false);
  assert.equal(shouldInjectSession({ ...nav, "sec-fetch-site": "same-site" }, base, { directLoopback: true }), false);
  // antes bastava Dest OU Mode
  assert.equal(shouldInjectSession({ "sec-fetch-dest": "document", "sec-fetch-site": "none" }, base, { directLoopback: true }), false);
  assert.equal(shouldInjectSession({ "sec-fetch-mode": "navigate", "sec-fetch-site": "none" }, base, { directLoopback: true }), false);
  // fetch/iframe não é navegação de topo
  assert.equal(shouldInjectSession({ ...nav, "sec-fetch-dest": "iframe" }, base, { directLoopback: true }), false);
  // Origin de outra origem
  assert.equal(shouldInjectSession({ ...nav, origin: "http://evil.test" }, base, { directLoopback: true }), false);
  // sem headers de navegador (curl simples)
  assert.equal(shouldInjectSession({}, base, { directLoopback: true }), false);
});
