import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

class ResponseMock {
  constructor() {
    this.status = 0;
    this.headers = {};
    this.body = "";
  }
  writeHead(status, headers) {
    this.status = status;
    this.headers = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  }
  end(body = "") {
    this.body += body;
  }
}

function request(method, body) {
  const req = new EventEmitter();
  req.method = method;
  queueMicrotask(() => {
    if (body !== undefined) req.emit("data", Buffer.from(JSON.stringify(body)));
    req.emit("end");
  });
  return req;
}

test("rotas de memória preservam autenticação, CORS e contexto", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "mestre-memory-routes-"));
  process.env.MESTRE_MEMORIES_DIR = directory;
  process.env.MESTRE_MEMORY_DB = join(directory, "routes.db");
  const routes = await import(`../../v10/memory-routes.js?test=${Date.now()}`);
  const manager = await import("../../v10/memory-manager.js");
  t.after(async () => {
    manager.closeMemoryDatabase();
    await rm(directory, { recursive: true, force: true });
  });

  const origin = "http://127.0.0.1:7777";
  const ctx = { isAuthorized: () => true, allowedOrigin: origin };
  const createRes = new ResponseMock();
  await routes.handleMemoryRoutes(
    request("POST", {
      userId: "jean",
      scope: "project",
      projectId: "mestre",
      type: "decision",
      title: "Banco",
      content: "Usar SQLite como fonte única.",
    }),
    createRes,
    new URL(`${origin}/memories/create`),
    ctx,
  );
  assert.equal(createRes.status, 201);
  assert.equal(createRes.headers["access-control-allow-origin"], origin);

  const contextRes = new ResponseMock();
  await routes.handleMemoryRoutes(
    request("GET"),
    contextRes,
    new URL(`${origin}/memories/context?q=SQLite&userId=jean&projectId=mestre`),
    ctx,
  );
  assert.equal(contextRes.status, 200);
  assert.match(JSON.parse(contextRes.body).text, /fonte única/);

  const unauthorizedRes = new ResponseMock();
  await routes.handleMemoryRoutes(
    request("GET"),
    unauthorizedRes,
    new URL(`${origin}/memories/list`),
    { ...ctx, isAuthorized: () => false },
  );
  assert.equal(unauthorizedRes.status, 403);
  assert.equal(unauthorizedRes.headers["access-control-allow-origin"], origin);
});
