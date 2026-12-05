import test from "node:test";
import assert from "node:assert/strict";
import { callMemoryTool, isMemoryTool, memoryToolSchemas } from "../memory-tools.js";

test("catálogo MCP publica todas as operações de memória planejadas", () => {
  assert.deepEqual(
    memoryToolSchemas.map((tool) => tool.name).sort(),
    ["memory_context", "memory_export", "memory_forget", "memory_list", "memory_remember", "memory_search", "memory_update"],
  );
  assert.equal(isMemoryTool("memory_search"), true);
  assert.equal(isMemoryTool("memory_unknown"), false);
});

test("memory_search encaminha escopo ao launcher autenticado", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return new Response(JSON.stringify({ success: true, memories: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const result = await callMemoryTool("memory_search", {
    query: "SQLite",
    userId: "jean",
    projectId: "mestre",
    limit: 3,
  }, {
    baseUrl: "http://127.0.0.1:7777",
    headers: (extra) => ({ "X-Mestre-Client": "mcp", "X-Mestre-Mcp-Token": "token", ...extra }),
  });

  assert.equal(result.isError, undefined);
  assert.match(request.url, /\/memories\/search\?/);
  assert.match(request.url, /q=SQLite/);
  assert.match(request.url, /projectId=mestre/);
  assert.equal(request.options.headers["X-Mestre-Mcp-Token"], "token");
});
