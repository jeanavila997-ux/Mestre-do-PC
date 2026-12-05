import test from "node:test";
import assert from "node:assert/strict";

import { parseSwInternalsDump } from "../tools/browser-sw-parse.js";

/* Dump no formato moderno do chromium://serviceworker-internals (Chrome/Edge 110+). */
const DUMP_MODERNO = `
Scope: https://app.exemplo.com/
Storage Key: https://app.exemplo.com
Registration ID: 3
Status: ACTIVATED

SW State: RUNNING
SW ID: 3
SW Script URL: https://app.exemplo.com/sw.js
SW Scope URL: https://app.exemplo.com/
Fetch Handler Existence: EXISTS
Events:
dispatch_event: install
`;

const DUMP_EXTENSAO = `
Scope: chrome-extension://abc123def/
Registration ID: 7
Status: ACTIVATED

SW State: STOPPED
SW ID: 7
SW Script URL: chrome-extension://abc123def/background.js
SW Scope URL: chrome-extension://abc123def/
Fetch Handler Existence: EXISTS_UNFUNCTIONAL
`;

const DUMP_REDUNDANTE = `
Scope: https://legado.exemplo.org/
Registration ID: 9
Status: REDUNDANT

SW State: STARTING
SW ID: 11
SW Script URL: https://legado.exemplo.org/worker.js
SW Scope URL: https://legado.exemplo.org/
Fetch Handler Existence: DOES_NOT_EXIST
`;

test("extrai workers do dump moderno: state, scope, script, running e fetch handler", () => {
  const r = parseSwInternalsDump(DUMP_MODERNO);
  assert.equal(r.ok, true);
  assert.equal(r.counts.workers, 1);
  assert.equal(r.counts.registrations, 1);
  assert.equal(r.counts.running, 1);
  const w = r.workers[0];
  assert.equal(w.state, "RUNNING");
  assert.equal(w.running, true);
  assert.equal(w.script, "https://app.exemplo.com/sw.js");
  assert.equal(w.scope, "https://app.exemplo.com/");
  assert.equal(w.kind, "page");
  assert.equal(w.fetchHandler, "EXISTS");
  assert.equal(w.fetchHandlerExists, true);
  assert.equal(w.fetchHandlerFunctional, true);
  const reg = r.registrations[0];
  assert.equal(reg.registrationId, "3");
  assert.equal(reg.status, "ACTIVATED");
  assert.equal(reg.storageKey, "https://app.exemplo.com");
});

test("service worker de extensao é classificado como kind 'extension'", () => {
  const r = parseSwInternalsDump(DUMP_EXTENSAO);
  assert.equal(r.counts.extensions, 1);
  const w = r.workers[0];
  assert.equal(w.kind, "extension");
  assert.equal(w.running, false);
  // EXISTS_UNFUNCTIONAL: handler existe, mas não é funcional (alvo do browser.sw.diff)
  assert.equal(w.fetchHandler, "EXISTS_UNFUNCTIONAL");
  assert.equal(w.fetchHandlerExists, true);
  assert.equal(w.fetchHandlerFunctional, false);
});

test("registro REDUNDANT e worker STARTING com fetch handler ausente", () => {
  const r = parseSwInternalsDump(DUMP_REDUNDANTE);
  assert.equal(r.registrations[0].status, "REDUNDANT");
  assert.equal(r.workers[0].state, "STARTING");
  assert.equal(r.workers[0].running, false);
  const w = r.workers[0];
  assert.equal(w.fetchHandler, "DOES_NOT_EXIST");
  assert.equal(w.fetchHandlerExists, false);
  assert.equal(w.fetchHandlerFunctional, false);
});

test("vários blocos no mesmo dump são separados corretamente", () => {
  const r = parseSwInternalsDump(DUMP_MODERNO + DUMP_EXTENSAO + DUMP_REDUNDANTE);
  assert.equal(r.counts.workers, 3);
  assert.equal(r.counts.registrations, 3);
  assert.equal(r.counts.extensions, 1);
  assert.equal(r.counts.running, 1);
  // Ordem preservada
  assert.deepEqual(r.workers.map((w) => w.state), ["RUNNING", "STOPPED", "STARTING"]);
});

test("dump vazio ou lixo não lança e devolve contadores zerados", () => {
  for (const lixo of ["", "  \n\n", "qualquer texto solto sem estrutura", "Key: value\nOutra: 123"]) {
    const r = parseSwInternalsDump(lixo);
    assert.deepEqual(r.counts, { workers: 0, registrations: 0, extensions: 0, running: 0 });
    assert.deepEqual(r.workers, []);
    assert.deepEqual(r.registrations, []);
  }
});

test("entrada não-string e dump gigante são rejeitados sem lançar", () => {
  for (const ruim of [null, undefined, 42, { dump: true }]) {
    const r = parseSwInternalsDump(ruim);
    assert.equal(r.ok, false);
    assert.match(r.error, /string/);
  }
  const r = parseSwInternalsDump("a".repeat(2_000_001));
  assert.equal(r.ok, false);
  assert.match(r.error, /excede/);
});

test("payload de injecao no meio do dump não é ecoado em campos estruturados", () => {
  const dump = `
SW State: RUNNING
SW ID: 3
SW Script URL: https://ok.exemplo/sw.js'); calc; ('x
SW Scope URL: https://ok.exemplo/
Linha sem chave: valor estranho $(whoami); rm
Fetch Handler Existence: EXISTS
`;
  const r = parseSwInternalsDump(dump);
  // A URL da chave conhecida volta (precisa para o relatório), mas não há
  // interpolação em comando — o parser não executa nada com o texto.
  assert.equal(r.workers[0].script, "https://ok.exemplo/sw.js'); calc; ('x");
  assert.equal(r.workers[0].state, "RUNNING");
});

test("formato antigo sem prefixo SW também é aceito", () => {
  const r = parseSwInternalsDump(`
State: RUNNING
Script URL: https://velho.exemplo/sw.js
Scope URL: https://velho.exemplo/
Fetch Handler Existence: SKIPPED
`);
  assert.equal(r.counts.workers, 1);
  assert.equal(r.workers[0].running, true);
  assert.equal(r.workers[0].script, "https://velho.exemplo/sw.js");
  assert.equal(r.workers[0].fetchHandler, "SKIPPED");
  assert.equal(r.workers[0].fetchHandlerExists, null);
});
