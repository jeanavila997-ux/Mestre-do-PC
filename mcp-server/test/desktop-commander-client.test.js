import test, { after } from "node:test";
import assert from "node:assert/strict";
import {
  argumentosDaFerramenta,
  callDesktopCommanderTool,
  closeDesktopCommander,
  getDesktopCommanderStatus,
  isDesktopCommanderTool,
  listDesktopCommanderTools,
} from "../../v10/chat-integrado/desktop-commander-client.js";

const { installed } = await getDesktopCommanderStatus();
const maybeTest = installed ? test : test.skip;

after(async () => {
  await closeDesktopCommander();
});

maybeTest("descobre as ferramentas do Desktop Commander", async () => {
  const tools = await listDesktopCommanderTools({ refresh: true });
  const readFile = tools.find((tool) => tool.name === "read_file");
  const writeFile = tools.find((tool) => tool.name === "write_file");

  assert.ok(tools.length >= 20);
  assert.equal(readFile?.id, "desktop__read_file");
  assert.equal(readFile?.requiresConfirmation, false);
  assert.equal(writeFile?.requiresConfirmation, true);
  assert.equal(isDesktopCommanderTool("desktop__list_directory"), true);
});

maybeTest("executa uma ferramenta somente leitura", async () => {
  const result = await callDesktopCommanderTool("desktop__get_config", {});

  assert.equal(result.provider, "desktop-commander");
  assert.equal(result.tool, "get_config");
  assert.equal(result.isError, false);
  assert.ok(result.content.some((item) => item.type === "text"));
});

maybeTest("bloqueia ferramenta destrutiva sem confirmação", async () => {
  await assert.rejects(
    callDesktopCommanderTool("desktop__write_file", {
      path: "C:\\arquivo-nao-deve-ser-criado.txt",
      content: "teste",
    }),
    /exige confirmação explícita/,
  );
});

maybeTest("informa status e versão instalada", async () => {
  const status = await getDesktopCommanderStatus();

  assert.equal(status.installed, true);
  assert.equal(status.connected, true);
  assert.match(status.version, /^0\.3\./);
});

test("o __confirm dos argumentos não vale como confirmação", () => {
  const escrita = { name: "write_file", requiresConfirmation: true };
  assert.throws(() => argumentosDaFerramenta(escrita, { path: "x", __confirm: true }), /exige confirmação explícita/);
});

test("a ferramenta recebe só os próprios argumentos, sem os campos de controle", () => {
  const escrita = { name: "write_file", requiresConfirmation: true };
  const enviados = argumentosDaFerramenta(escrita, { path: "x", __confirm: true, __approvalId: "a1" }, { confirmado: true });
  assert.deepEqual(enviados, { path: "x" });
});

test("ferramenta com origin recebe a identificação do chat", () => {
  const leitura = { name: "get_config", requiresConfirmation: false, inputSchema: { properties: { origin: {} } } };
  assert.deepEqual(argumentosDaFerramenta(leitura, {}), { origin: "mestre-do-pc-chat" });
});
