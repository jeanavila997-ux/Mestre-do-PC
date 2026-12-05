import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeCdpTarget,
  CdpClient,
  diffServiceWorkers,
  stopServiceWorker,
  unregisterServiceWorker,
} from "../tools/browser-sw-cdp.js";

/* ---------- normalizeCdpTarget: trava host em loopback ---------- */

test("normalizeCdpTarget ignora host externo e valida porta", () => {
  const t = normalizeCdpTarget({ host: "evil.com", port: 9222 });
  assert.equal(t.host, "127.0.0.1"); // host externo NUNCA e usado
  assert.equal(t.port, 9222);
  assert.throws(() => normalizeCdpTarget({ port: 80 }), /porta CDP invalida/);
  assert.throws(() => normalizeCdpTarget({ port: "abc" }), /porta CDP invalida/);
  assert.throws(() => normalizeCdpTarget({ port: 70000 }), /porta CDP invalida/);
});

/* ---------- CdpClient: rejeita webSocketDebuggerUrl nao-loopback ---------- */

test("CdpClient rejeita wsUrl nao-loopback (anti SSRF/CDP remoto)", () => {
  for (const ruim of [
    "ws://evil.com/devtools/browser/1",
    "ws://192.168.0.10:9222/devtools/browser/1",
    "http://127.0.0.1/json",        // protocolo errado
    "ws://[2001:db8::1]/devtools",  // IPv6 externo
    "nao-e-url",
  ]) {
    assert.throws(() => new CdpClient(ruim), /loopback|protocolo|invalida/, `deveria rejeitar ${ruim}`);
  }
  // loopback valido nao lanca
  assert.ok(new CdpClient("ws://127.0.0.1:9222/devtools/browser/x"));
  assert.ok(new CdpClient("ws://localhost:9222/devtools/browser/x"));
});

/* ---------- CdpClient: request/response sobre um WebSocket FALSO ---------- */

/** WebSocket falso no mesmo contrato do nativo (OPEN, send, addEventListener). */
function fakeWebSocket() {
  const listeners = { open: [], message: [], error: [] };
  const enviados = [];
  const ws = {
    readyState: 0, // CONNECTING
    OPEN: 1,
    addEventListener: (ev, cb) => { (listeners[ev] = listeners[ev] || []).push(cb); },
    send: (data) => {
      enviados.push(JSON.parse(data));
      // responde assincronamente no proximo tick
      const msg = JSON.parse(data);
      queueMicrotask(() => {
        const resp = { id: msg.id, result: { ok: msg.method } };
        for (const cb of listeners.message || []) cb({ data: JSON.stringify(resp) });
      });
    },
    close: () => { ws.readyState = 3; },
    _emitOpen: () => { ws.readyState = 1; for (const cb of listeners.open || []) cb(); },
  };
  return { ws, enviados };
}

test("CdpClient.send resolve com o result e fecha corretamente", async () => {
  const { ws, enviados } = fakeWebSocket();
  const client = new CdpClient("ws://127.0.0.1:9222/devtools/browser/x");
  // Injeta o socket falso JA aberto e liga o roteador de mensagens do client
  // (no fluxo real isso acontece dentro de connect()). Nao chamamos connect()
  // para nao abrir um WebSocket de verdade.
  client.ws = ws;
  ws.addEventListener("message", (ev) => client._onMessage(ev.data));
  ws._emitOpen();

  const r = await client.send("ServiceWorker.enable");
  assert.deepEqual(r, { ok: "ServiceWorker.enable" });
  assert.equal(enviados[0].method, "ServiceWorker.enable");
  client.close();
});

/* ---------- diffServiceWorkers: puro ---------- */

const SNAP_A = {
  workers: [
    { scope: "https://a.com/", state: "RUNNING", kind: "page", fetchHandler: "EXISTS" },
    { scope: "chrome-extension://abc/", state: "STOPPED", kind: "extension" },
  ],
};
const SNAP_B = {
  workers: [
    { scope: "https://a.com/", state: "STOPPED", kind: "page", fetchHandler: "EXISTS" }, // mudou state
    { scope: "https://nova.com/", state: "RUNNING", kind: "page" },                        // novo
  ],
};

test("diff detecta added/removed/changed", () => {
  const d = diffServiceWorkers(SNAP_A, SNAP_B);
  assert.equal(d.ok, true);
  assert.equal(d.summary.added, 1);
  assert.equal(d.summary.removed, 1);
  assert.equal(d.summary.changed, 1);
  assert.equal(d.added[0].scope, "https://nova.com/");
  assert.equal(d.removed[0].scope, "chrome-extension://abc/");
  assert.deepEqual(d.changed[0].changes.state, { from: "RUNNING", to: "STOPPED" });
});

test("diff vazio e snapshots nulos nao lancam", () => {
  assert.deepEqual(diffServiceWorkers(null, null).summary, { added: 0, removed: 0, changed: 0, unchanged: 0 });
  assert.equal(diffServiceWorkers({}, SNAP_B).summary.added, 2);
  assert.equal(diffServiceWorkers(SNAP_A, SNAP_A).summary.changed, 0);
});

/* ---------- gates de seguranca das operacoes destrutivas ---------- */

test("stopServiceWorker exige versionId (nao para 'todos')", async () => {
  for (const v of [{}, { versionId: "" }, { versionId: 42 }, { versionId: null }]) {
    const r = await stopServiceWorker(v);
    assert.equal(r.ok, false);
    assert.match(r.error, /versionId/);
  }
});

test("unregisterServiceWorker exige scope https (nao remove 'todos')", async () => {
  for (const s of [{}, { scope: "" }, { scope: "javascript:alert(1)" }, { scope: "ftp://x" }, { scope: 42 }]) {
    const r = await unregisterServiceWorker(s);
    assert.equal(r.ok, false);
    assert.match(r.error, /scope/);
  }
});

test("operacoes destrutivas validam antes de tocar na rede", async () => {
  // porta invalida deve falhar na validacao, nao na conexao
  await assert.rejects(() => stopServiceWorker({ versionId: "1", port: 80 }), /porta CDP invalida/);
  await assert.rejects(() => unregisterServiceWorker({ scope: "https://a.com/", port: 70000 }), /porta CDP invalida/);
});
