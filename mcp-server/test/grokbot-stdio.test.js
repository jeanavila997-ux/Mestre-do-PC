import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const SERVIDOR = fileURLToPath(new URL("../../v10/grokbot-mcp-server.js", import.meta.url));
const PEDIDO = { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "mestre_optimize_ram_and_temp", arguments: {} } };

function perguntar(url) {
  return new Promise((resolve, reject) => {
    const filho = spawn(process.execPath, [SERVIDOR], {
      env: { ...process.env, MESTRE_MCP_URL: url, MESTRE_LOCAL_MCP_TOKEN: "token-de-teste" },
      stdio: ["pipe", "pipe", "ignore"],
    });
    let saida = "";
    filho.stdout.on("data", (d) => {
      saida += d;
      if (saida.includes("\n")) { filho.kill(); resolve(JSON.parse(saida.split("\n")[0])); }
    });
    filho.on("error", reject);
    filho.stdin.write(JSON.stringify(PEDIDO) + "\n");
  });
}

test("proxy stdio: recusa do launcher não cai na execução local", async (t) => {
  let cabecalhos;
  const falso = createServer((req, res) => { cabecalhos = req.headers; res.writeHead(401); res.end(); });
  await new Promise((r) => falso.listen(0, "127.0.0.1", r));
  t.after(() => falso.close());

  const resposta = await perguntar(`http://127.0.0.1:${falso.address().port}/mcp`);
  assert.equal(resposta.error.code, -32001);
  assert.equal(cabecalhos["x-mestre-client"], "mcp");
  assert.equal(cabecalhos["x-mestre-mcp-token"], "token-de-teste");
});

test("proxy stdio: launcher fora do ar não limpa nada", async () => {
  const resposta = await perguntar("http://127.0.0.1:1/mcp");
  assert.equal(resposta.error.code, -32000);
});
