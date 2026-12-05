/**
 * MOD-SW (Sprint 4) — Service Workers via Chrome DevTools Protocol (CDP).
 *
 * Conecta DIRETO no endpoint de debug do navegador (porta 9222, host travado
 * em 127.0.0.1) usando o WebSocket NATIVO do Node — sem abrir porta nova e sem
 * depender do chrome-devtools-mcp (que nao expoe ServiceWorker).
 *
 * Por que CDP raw: o dump textual (browser_sw_parse) cobre leitura estatica;
 * aqui temos o estado VIVO — workers ativos, clients controlados e as acoes
 * destrutivas stop/unregister. O parser de texto e este modulo compartilham o
 * formato de saida (scope/kind/state/fetchHandler) para o diff funcionar.
 *
 * Seguranca:
 *  - Host SEMPRE 127.0.0.1 (nunca localhost, nunca IP externo). A porta e
 *    configuravel mas limitada a 1024-65535; nao ha como apontar para fora.
 *  - webSocketDebuggerUrl vem do proprio endpoint local e so e aceito se o
 *    host for loopback.
 *  - stop/unregister sao destrutivos e NUNCA rodam sem escopo explicito
 *    (scope ou registrationId) — nada de varrer e derrubar tudo.
 */

const LOOPBACK = "127.0.0.1";
const DEFAULT_PORT = 9222;
const MIN_TIMEOUT = 500;
const MAX_TIMEOUT = 15000;

/** Garante host loopback e porta valida. Nunca deixa apontar para fora. */
export function normalizeCdpTarget({ host, port } = {}) {
  // host e IGNORADO de proposito: sempre loopback. Aceitar host externo seria
  // um SSRF/CDP-remoto disfarcado de diagnostico.
  const p = Number(port ?? DEFAULT_PORT);
  if (!Number.isInteger(p) || p < 1024 || p > 65535) {
    throw new Error(`porta CDP invalida: ${port} (use 1024-65535, padrao ${DEFAULT_PORT})`);
  }
  return { host: LOOPBACK, port: p };
}

/** Extrai host:porta de uma webSocketDebuggerUrl e valida loopback. */
function assertLoopbackWs(wsUrl) {
  let u;
  try {
    u = new URL(wsUrl);
  } catch {
    throw new Error("webSocketDebuggerUrl invalida");
  }
  if (u.protocol !== "ws:" && u.protocol !== "wss:") {
    throw new Error(`protocolo nao suportado: ${u.protocol}`);
  }
  const h = u.hostname;
  const loop = h === "127.0.0.1" || h === "localhost" || h === "[::1]" || h === "::1";
  if (!loop) throw new Error(`webSocketDebuggerUrl aponta para host nao-loopback: ${h}`);
  return u;
}

/**
 * Cliente CDP minimo sobre o WebSocket nativo do Node.
 * Uma conexao por operacao (abre, executa, fecha) — sem estado persistente.
 */
export class CdpClient {
  constructor(wsUrl, { timeoutMs = 8000 } = {}) {
    assertLoopbackWs(wsUrl);
    this.wsUrl = wsUrl;
    this.timeoutMs = Math.max(MIN_TIMEOUT, Math.min(MAX_TIMEOUT, timeoutMs));
    this.ws = null;
    this._nextId = 1;
    this._pending = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        try { ws.close(); } catch { /* noop */ }
        reject(new Error(`timeout ao conectar CDP (${this.timeoutMs} ms)`));
      }, this.timeoutMs);
      ws.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
      ws.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("falha na conexao CDP (navegador com --remote-debugging-port aberto?)"));
      }, { once: true });
      ws.addEventListener("message", (ev) => this._onMessage(ev.data));
    });
  }

  send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error("WebSocket CDP nao esta aberto"));
        return;
      }
      const id = this._nextId++;
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error(`timeout em ${method} (${this.timeoutMs} ms)`));
      }, this.timeoutMs);
      this._pending.set(id, { resolve, reject, timer });
      const msg = { id, method, params };
      if (sessionId) msg.sessionId = sessionId;
      this.ws.send(JSON.stringify(msg));
    });
  }

  _onMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.id === undefined) return; // evento — ignorado (operacao e request/response)
    const entry = this._pending.get(msg.id);
    if (!entry) return;
    this._pending.delete(msg.id);
    clearTimeout(entry.timer);
    if (msg.error) entry.reject(new Error(msg.error.message || "erro CDP"));
    else entry.resolve(msg.result);
  }

  close() {
    for (const [, e] of this._pending) { clearTimeout(e.timer); e.reject(new Error("conexao fechada")); }
    this._pending.clear();
    try { this.ws?.close(); } catch { /* noop */ }
    this.ws = null;
  }
}

/** GET http://127.0.0.1:<port>/json/version -> { webSocketDebuggerUrl }. */
async function fetchJson(port, path) {
  const url = `http://${LOOPBACK}:${port}${path}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`CDP HTTP ${res.status} em ${path}`);
  return res.json();
}

/** Abre uma conexao no nivel do BROWSER (nao de aba) — necessario para ServiceWorker. */
async function withBrowserConnection({ port, timeoutMs }, fn) {
  const version = await fetchJson(port, "/json/version");
  const wsUrl = version?.webSocketDebuggerUrl;
  if (!wsUrl) throw new Error("CDP sem webSocketDebuggerUrl (navegador nao e Chromium?)");
  const client = new CdpClient(wsUrl, { timeoutMs });
  try {
    await client.connect();
    return await fn(client);
  } finally {
    client.close();
  }
}

/** Anexa a um target de pagina e devolve o sessionId (dominio SW vive na sessao). */
async function attachPageSession(client) {
  const targets = await client.send("Target.getTargets");
  const infos = targets?.targetInfos || [];
  const page = infos.find((t) => t.type === "page") || infos[0];
  if (!page) throw new Error("nenhum target CDP disponivel para anexar");
  const attach = await client.send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
  const sessionId = attach?.sessionId;
  if (!sessionId) throw new Error("falha ao anexar ao target (sem sessionId)");
  return sessionId;
}

function kindFromUrl(url) {
  return /(?:chrome|edge|chromium|brave)-extension:/i.test(String(url || "")) ? "extension" : "page";
}

/** Normaliza um registro CDP no mesmo formato do parser de texto (para o diff). */
function normalizeRegistration(reg) {
  const scope = reg.scopeURL || reg.scope || null;
  return {
    registrationId: reg.id != null ? String(reg.id) : null,
    scope,
    kind: kindFromUrl(scope),
    // CDP nao expoe o state textual do dump; o estado vivo vem das versoes.
    isDeleted: !!reg.isDeleted,
  };
}

function normalizeVersion(ver) {
  return {
    versionId: ver.versionId != null ? String(ver.versionId) : null,
    registrationId: ver.registrationId != null ? String(ver.registrationId) : null,
    scriptURL: ver.scriptURL || null,
    status: ver.status || null,          // new/installing/installed/activating/activated/redundant
    runningStatus: ver.runningStatus || null, // running/starting/stopping/stopped
    kind: kindFromUrl(ver.scriptURL),
    controlledClients: Array.isArray(ver.controlledClients) ? ver.controlledClients.length : 0,
  };
}

/**
 * browser.sw.inspect — estado VIVO dos service workers via CDP.
 * Somente leitura. O dominio ServiceWorker NAO existe no nivel do browser:
 * e preciso anexar a um target (Target.attachToTarget, flatten) e habilitar
 * o ServiceWorker na SESSAO resultante. Coletamos os eventos
 * workerRegistrationUpdated/workerVersionUpdated durante uma janela curta.
 */
export async function inspectServiceWorkers({ port = DEFAULT_PORT, timeoutMs = 8000, settleMs = 1500 } = {}) {
  const target = normalizeCdpTarget({ port });
  return withBrowserConnection({ port: target.port, timeoutMs }, async (client) => {
    const registrations = new Map();
    const versions = new Map();

    // Coleta passiva: roteia eventos (id undefined) para os mapas. O resto
    // (respostas com id) segue para o _onMessage original.
    const originalOnMessage = client._onMessage.bind(client);
    client._onMessage = (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (msg.method === "ServiceWorker.workerRegistrationUpdated") {
        for (const r of msg.params?.registrations || []) {
          const n = normalizeRegistration(r);
          if (n.registrationId) registrations.set(n.registrationId, n);
        }
        return;
      }
      if (msg.method === "ServiceWorker.workerVersionUpdated") {
        for (const v of msg.params?.versions || []) {
          const n = normalizeVersion(v);
          if (n.versionId) versions.set(n.versionId, n);
        }
        return;
      }
      originalOnMessage(raw);
    };

    // Anexa a um target de pagina para obter uma sessao com o dominio SW.
    const targets = await client.send("Target.getTargets");
    const infos = targets?.targetInfos || [];
    const page = infos.find((t) => t.type === "page") || infos[0];
    if (!page) throw new Error("nenhum target CDP disponivel para anexar");
    const attach = await client.send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
    const sessionId = attach?.sessionId;
    if (!sessionId) throw new Error("falha ao anexar ao target (sem sessionId)");

    await client.send("ServiceWorker.enable", {}, sessionId);
    await new Promise((r) => setTimeout(r, Math.max(200, Math.min(5000, settleMs))));

    const workers = [...versions.values()].map((v) => ({
      ...v,
      scope: registrations.get(v.registrationId)?.scope ?? null,
      running: String(v.runningStatus).toLowerCase() === "running",
    }));

    return {
      ok: true,
      command: "browser.sw.inspect",
      port: target.port,
      timestampUtc: new Date().toISOString(),
      counts: {
        registrations: registrations.size,
        workers: workers.length,
        running: workers.filter((w) => w.running).length,
        extensions: workers.filter((w) => w.kind === "extension").length,
      },
      registrations: [...registrations.values()],
      workers,
    };
  });
}

/**
 * browser.sw.stop — para um worker ativo (destrutivo, reversivel: o SW reinicia
 * na proxima navegacao). EXIGE registrationId+scope E um client alvo.
 * Nota CDP: ServiceWorker.stopWorker despacha para a versao em execucao.
 */
export async function stopServiceWorker({ versionId, port = DEFAULT_PORT, timeoutMs = 8000 } = {}) {
  if (!versionId || typeof versionId !== "string") {
    return { ok: false, command: "browser.sw.stop", error: "versionId obrigatorio (obtenha via browser.sw.inspect). Nao paramos 'todos' de proposito." };
  }
  const target = normalizeCdpTarget({ port });
  return withBrowserConnection({ port: target.port, timeoutMs }, async (client) => {
    const sessionId = await attachPageSession(client);
    await client.send("ServiceWorker.enable", {}, sessionId);
    await client.send("ServiceWorker.stopWorker", { versionId }, sessionId);
    return { ok: true, command: "browser.sw.stop", versionId, stopped: true };
  });
}

/**
 * browser.sw.unregister — remove o registro do service worker (destrutivo).
 * EXIGE scope explicito. A pagina perde o offline cache ate o SW re-registrar.
 */
export async function unregisterServiceWorker({ scope, port = DEFAULT_PORT, timeoutMs = 8000 } = {}) {
  if (!scope || typeof scope !== "string" || !/^https?:\/\//i.test(scope)) {
    return { ok: false, command: "browser.sw.unregister", error: "scope (URL https://...) obrigatorio. Nao removemos 'todos' de proposito." };
  }
  const target = normalizeCdpTarget({ port });
  return withBrowserConnection({ port: target.port, timeoutMs }, async (client) => {
    const sessionId = await attachPageSession(client);
    await client.send("ServiceWorker.enable", {}, sessionId);
    await client.send("ServiceWorker.unregister", { scopeURL: scope }, sessionId);
    return { ok: true, command: "browser.sw.unregister", scope, unregistered: true };
  });
}

/**
 * browser.sw.diff — compara dois snapshots (do parser de texto OU do inspect).
 * Calculo puro, sem tocar no navegador. Entrada: { before, after } com .workers[].
 */
export function diffServiceWorkers(before, after) {
  const norm = (snap) => {
    const workers = Array.isArray(snap?.workers) ? snap.workers : [];
    const key = (w) => w.scope || w.script || w.scriptURL || w.id || w.versionId || JSON.stringify(w).slice(0, 40);
    const map = new Map();
    for (const w of workers) map.set(key(w), w);
    return map;
  };
  const a = norm(before);
  const b = norm(after);

  const added = [];
  const removed = [];
  const changed = [];

  for (const [k, w] of b) {
    if (!a.has(k)) { added.push({ scope: k, kind: w.kind ?? null, state: w.state ?? w.runningStatus ?? null }); continue; }
    const prev = a.get(k);
    const mudancas = {};
    const campos = ["state", "runningStatus", "status", "fetchHandler", "kind", "running"];
    for (const c of campos) {
      const antes = prev[c]; const depois = w[c];
      if (antes !== undefined && depois !== undefined && antes !== depois) mudancas[c] = { from: antes, to: depois };
    }
    if (Object.keys(mudancas).length) changed.push({ scope: k, changes: mudancas });
  }
  for (const [k, w] of a) {
    if (!b.has(k)) removed.push({ scope: k, kind: w.kind ?? null, state: w.state ?? w.runningStatus ?? null });
  }

  return {
    ok: true,
    command: "browser.sw.diff",
    summary: { added: added.length, removed: removed.length, changed: changed.length, unchanged: b.size - added.length - changed.length },
    added, removed, changed,
  };
}
