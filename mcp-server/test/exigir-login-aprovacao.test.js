// O que muda a whitelist ou executa algo sensível depende do dono: login de
// administrador no painel local ou, para a IA, aprovação de uso único.
//
// Os pedidos usam ids que não existem e corpos incompletos de propósito. Se uma
// trava sumir, o launcher responde 400 ou 404 e o teste falha sem ter alterado
// o catálogo nem encerrado processo algum.
import test from "node:test";
import { ADMIN_TEST_ENV } from "./helpers/admin-login.js";
import { TEST_MCP_TOKEN } from "./helpers/launcher-test-env.js";
import { dashboardHeaders } from "./helpers/dashboard-session.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const TIPO_JSON = { "Content-Type": "application/json" };
const ia = { ...TIPO_JSON, "X-Mestre-Client": "mcp", "X-Mestre-Mcp-Token": TEST_MCP_TOKEN };
const extensao = { ...TIPO_JSON, "X-Mestre-Client": "browser-extension", "X-Mestre-Extension-Token": "teste-extensao" };
const notepad = { ...TIPO_JSON, "X-Mestre-Client": "notepad-plus-plus", "X-Mestre-Npp-Token": "teste-notepad" };
const celular = {
  ...TIPO_JSON,
  "X-Mestre-Client": "v10-web",
  "X-Mestre-Mobile-Token": "teste-celular",
  "X-Forwarded-For": "192.168.0.20",
};
const TOKENS_ENV = {
  MESTRE_EXTENSION_TOKEN: "teste-extensao",
  MESTRE_NPP_TOKEN: "teste-notepad",
  MESTRE_MOBILE_TOKEN: "teste-celular",
};

async function reservePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startLauncher(t, extraEnv = {}) {
  const port = await reservePort();
  const base = `http://127.0.0.1:${port}`;
  const auditoria = mkdtempSync(join(tmpdir(), "mestre-auditoria-"));
  const child = spawn(process.execPath, [join(root, "v10", "launcher.js")], {
    cwd: join(root, "v10"),
    env: {
      ...process.env, ...ADMIN_TEST_ENV, ...TOKENS_ENV,
      MPC_PORT: String(port), MESTRE_AUDIT_LOG_DIR: auditoria, ...extraEnv,
    },
    windowsHide: true,
    stdio: "ignore",
  });
  t.after(async () => {
    const saiu = new Promise((resolve) => child.once("exit", resolve));
    child.kill();
    await saiu;
    rmSync(auditoria, { recursive: true, force: true });
  });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try { if ((await fetch(base + "/ping")).ok) return base; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Launcher não iniciou.");
}

async function painel(base) {
  const comLogin = await dashboardHeaders(base);
  const { Cookie: _login, ...semLogin } = comLogin;
  return { comLogin, semLogin };
}

function post(url, headers, corpo) {
  return fetch(url, { method: "POST", headers, body: JSON.stringify(corpo) });
}

function permitir(base, headers, approvalId) {
  return post(`${base}/aprovacoes/${approvalId}/permitir`, headers, {});
}

// ── Whitelist ─────────────────────────────────────────────────────────

const ESCRITAS_NA_WHITELIST = [
  { method: "POST", rota: "/operations", comLogin: 400 },
  { method: "PUT", rota: "/operations/id-que-nao-existe", comLogin: 404 },
  { method: "POST", rota: "/operations/id-que-nao-existe/toggle", comLogin: 404 },
  { method: "DELETE", rota: "/operations/id-que-nao-existe", comLogin: 404 },
];

test("só o painel local com login altera a whitelist", async (t) => {
  const base = await startLauncher(t);
  const { comLogin, semLogin } = await painel(base);
  const escrever = ({ method, rota }, headers) =>
    fetch(base + rota, { method, headers, body: method === "DELETE" ? undefined : "{}" });

  for (const [nome, headers] of Object.entries({ ia, extensao, notepad, celular })) {
    assert.equal((await fetch(base + "/operations", { headers })).status, 200, `${nome} continua lendo o catálogo`);
    for (const escrita of ESCRITAS_NA_WHITELIST) {
      assert.equal((await escrever(escrita, headers)).status, 403, `${nome}: ${escrita.method} ${escrita.rota}`);
    }
  }

  for (const escrita of ESCRITAS_NA_WHITELIST) {
    const recusa = await escrever(escrita, semLogin);
    assert.equal(recusa.status, 401, `painel sem login: ${escrita.method} ${escrita.rota}`);
    const corpo = await recusa.json();
    assert.equal(corpo.state, "admin_login_required");
    assert.ok(corpo.error, "a tela mostra o motivo a partir de error");

    // Com login o pedido passa da trava e só para na validação do catálogo.
    assert.equal((await escrever(escrita, comLogin)).status, escrita.comLogin, `painel com login: ${escrita.method} ${escrita.rota}`);
  }
});

// ── Desktop Commander ─────────────────────────────────────────────────

const FERRAMENTA = "desktop__ferramenta_de_teste";

test("Desktop Commander: confirmação no corpo do pedido não substitui o login", async (t) => {
  const base = await startLauncher(t);
  const { comLogin, semLogin } = await painel(base);
  const chamar = (headers) => post(`${base}/api/tools/${FERRAMENTA}`, headers, { __confirm: true });

  const recusa = await chamar(semLogin);
  assert.equal(recusa.status, 401);
  assert.equal((await recusa.json()).state, "admin_login_required");
  for (const [nome, headers] of Object.entries({ extensao, notepad, celular })) {
    assert.equal((await chamar(headers)).status, 403, nome);
  }

  // Com login passa da trava; 404 porque a ferramenta de teste não existe.
  assert.equal((await chamar(comLogin)).status, 404);
});

test("Desktop Commander: a IA precisa de aprovação presa à ferramenta e aos argumentos", async (t) => {
  const base = await startLauncher(t);
  const { comLogin } = await painel(base);
  const chamar = (corpo) => post(`${base}/api/tools/${FERRAMENTA}`, ia, corpo);
  const argumentos = { path: "C:\\teste.txt" };

  const pedido = await chamar({ ...argumentos, __confirm: true });
  assert.equal(pedido.status, 409);
  const { state, approvalId } = await pedido.json();
  assert.equal(state, "pending");

  // Quem aprova vê a ferramenta e os argumentos.
  const { pendentes } = await (await fetch(base + "/aprovacoes/pendentes", { headers: comLogin })).json();
  assert.deepEqual(pendentes.map((p) => [p.action, p.args]), [["desktop_commander", { ferramenta: FERRAMENTA, argumentos }]]);

  assert.equal((await chamar({ ...argumentos, __approvalId: approvalId })).status, 403, "antes do Permitir");
  assert.equal((await permitir(base, comLogin, approvalId)).status, 200);
  assert.equal((await chamar({ path: "C:\\outro.txt", __approvalId: approvalId })).status, 403, "outro argumento");
  assert.equal((await chamar({ ...argumentos, __approvalId: approvalId })).status, 404, "aprovada: passa da trava");
  assert.equal((await chamar({ ...argumentos, __approvalId: approvalId })).status, 403, "uso único");
});

test("Desktop Commander: argumento grande demais para a tela não vira pedido de aprovação", async (t) => {
  const base = await startLauncher(t);
  const { comLogin } = await painel(base);
  const res = await post(`${base}/api/tools/${FERRAMENTA}`, ia, { content: "x".repeat(10_000) });
  assert.equal(res.status, 413);
  const { pendentes } = await (await fetch(base + "/aprovacoes/pendentes", { headers: comLogin })).json();
  assert.deepEqual(pendentes, []);
});

// ── MCP em HTTP ───────────────────────────────────────────────────────

async function rodarPeloMcp(base, argumentos) {
  const res = await post(base + "/mcp", ia, {
    jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "mestre_run_operation", arguments: argumentos },
  });
  const { result } = await res.json();
  return { erro: result.isError, texto: result.content[0].text };
}

test("MCP em HTTP: operação destrutiva só roda com aprovação de uso único", async (t) => {
  const base = await startLauncher(t);
  const { comLogin } = await painel(base);
  // Processo que não existe: mesmo aprovada, a operação não encerra nada.
  const operacao = { id: "encerrar_processo", params: { nome: "processo-inexistente-do-teste" } };

  const pedido = JSON.parse((await rodarPeloMcp(base, operacao)).texto);
  assert.equal(pedido.success, false);
  assert.equal(pedido.state, "pending");
  assert.ok(pedido.approvalId);
  assert.equal("output" in pedido, false, "nada rodou");
  const aprovado = { ...operacao, approvalId: pedido.approvalId };

  const cedo = await rodarPeloMcp(base, aprovado);
  assert.equal(cedo.erro, true);
  assert.match(cedo.texto, /ainda não foi permitida/);

  assert.equal((await permitir(base, comLogin, pedido.approvalId)).status, 200);
  const trocado = await rodarPeloMcp(base, { ...aprovado, params: { nome: "outro-processo-do-teste" } });
  assert.equal(trocado.erro, true);
  assert.match(trocado.texto, /não corresponde/);

  assert.equal(JSON.parse((await rodarPeloMcp(base, aprovado)).texto).success, true);
  const reuso = await rodarPeloMcp(base, aprovado);
  assert.equal(reuso.erro, true);
  assert.match(reuso.texto, /já foi usada/);
});

test("MCP em HTTP: operação comum continua sem aprovação", async (t) => {
  const base = await startLauncher(t);
  assert.equal(JSON.parse((await rodarPeloMcp(base, { id: "ver_uso_ram" })).texto).success, true);
});

// ── Modo Livre ────────────────────────────────────────────────────────

test("/modo-livre recusa valor que não seja true nem false", async (t) => {
  const base = await startLauncher(t);
  const { comLogin, semLogin } = await painel(base);
  for (const [nome, headers] of Object.entries({ comLogin, semLogin, ia, extensao })) {
    for (const enabled of ["true", "false", 1, 0, {}, [], null, undefined]) {
      const res = await post(base + "/modo-livre", headers, { enabled, confirmacaoHumana: true });
      assert.equal(res.status, 400, `${nome}: ${JSON.stringify(enabled)}`);
    }
  }
  assert.equal((await (await fetch(base + "/modo-livre", { headers: comLogin })).json()).enabled, false);
});

test("Modo Livre sobe desligado mesmo com MESTRE_MODO_LIVRE=1", async (t) => {
  const base = await startLauncher(t, { MESTRE_MODO_LIVRE: "1" });
  const estado = await (await fetch(base + "/modo-livre", { headers: ia })).json();
  assert.deepEqual(estado, { enabled: false, expiresAt: null });
});

test("Modo Livre não volta ligado de um estado salvo em disco", async (t) => {
  const arquivo = join(root, "logs", "config", "modo-livre.json");
  const anterior = await readFile(arquivo).catch(() => null);
  t.after(() => (anterior ? writeFile(arquivo, anterior) : rm(arquivo, { force: true })));
  await mkdir(dirname(arquivo), { recursive: true });
  await writeFile(arquivo, JSON.stringify({ enabled: true, expiresAt: "2099-01-01T00:00:00.000Z" }));

  const base = await startLauncher(t);
  const estado = await (await fetch(base + "/modo-livre", { headers: ia })).json();
  assert.deepEqual(estado, { enabled: false, expiresAt: null });
});

test("prazo mal escrito não deixa o Modo Livre ligado sem validade", async (t) => {
  const base = await startLauncher(t, { MESTRE_MODO_LIVRE_TTL_MS: "5min" });
  const { comLogin } = await painel(base);
  const ligado = await (await post(base + "/modo-livre", comLogin, { enabled: true, confirmacaoHumana: true })).json();
  assert.equal(ligado.enabled, true);
  assert.equal(ligado.ttlMs, 5 * 60 * 1000);
  const restante = Date.parse(ligado.expiresAt) - Date.now();
  assert.ok(restante > 0 && restante <= ligado.ttlMs, `expira em ${ligado.expiresAt}`);
});

// ── Ferramentas do /mcp que alteram o PC fora da whitelist ────────────

for (const [ferramenta, extras] of [
  ["mestre_optimize_ram_and_temp", {}],
  ["grokbot__optimize_pc", {}],
  ["mestre_turbo_otimizar", { confirmar: true }],
]) {
  // Só o pedido e a recusa: nunca aprova, para a suíte não limpar a máquina.
  test(`MCP em HTTP: ${ferramenta} não roda sem aprovação`, async (t) => {
    const base = await startLauncher(t);
    const { comLogin } = await painel(base);
    const chamar = async (args) => (await (await post(base + "/mcp", ia, {
      jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: ferramenta, arguments: args },
    })).json()).result;

    const pedido = JSON.parse((await chamar(extras)).content[0].text);
    assert.equal(pedido.state, "pending");
    const cedo = await chamar({ ...extras, approvalId: pedido.approvalId });
    assert.equal(cedo.isError, true);
    const inventado = await chamar({ ...extras, approvalId: "inventado" });
    assert.equal(inventado.isError, true);
    const { pendentes } = await (await fetch(base + "/aprovacoes/pendentes", { headers: comLogin })).json();
    assert.deepEqual(pendentes.map((p) => [p.action, p.args.ferramenta]), [["mcp_tool", ferramenta]]);
  });
}
