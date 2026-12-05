// Ferramentas sugeridas para o PC: instaladores winget no menu "Instalações".
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const FERRAMENTAS = [
  { id: "instalar_7_zip", pacote: "7zip.7zip" },
  { id: "instalar_notepad", pacote: "Notepad++.Notepad++" },
  { id: "instalar_power_toys", pacote: "Microsoft.PowerToys" },
  { id: "instalar_everything", pacote: "voidtools.Everything" },
  { id: "instalar_obs_studio", pacote: "OBSProject.OBSStudio" },
  { id: "instalar_bitwarden", pacote: "Bitwarden.Bitwarden" },
];

async function catalog() {
  return JSON.parse(await readFile(join(root, "v10", "allowed-operations.json"), "utf8"));
}

test("instaladores das ferramentas estão no menu Instalações com o pacote winget certo", async () => {
  const byId = new Map((await catalog()).operations.map((op) => [op.id, op]));
  for (const f of FERRAMENTAS) {
    const op = byId.get(f.id);
    assert.ok(op, `faltando no catálogo: ${f.id}`);
    assert.equal(op.category, "Instalações", f.id);
    assert.equal(op.destructive, false, f.id);
    assert.match(op.command, /winget install/, f.id);
    assert.ok(op.command.includes(f.pacote), `${f.id}: pacote ${f.pacote} ausente`);
    assert.ok(op.description && op.description.length > 10, `${f.id}: descrição da função ausente`);
  }
});

test("instaladores viram tools MCP com destructiveHint false", async () => {
  const { OperationRegistry } = await import(pathToFileURL(join(root, "v10", "operation-registry.js")).href);
  const schemas = new Map(new OperationRegistry(await catalog()).buildMcpToolSchemas().map((t) => [t.name, t]));
  for (const f of FERRAMENTAS) {
    const tool = schemas.get(f.id);
    assert.ok(tool, `tool MCP ausente: ${f.id}`);
    assert.equal(tool.annotations.destructiveHint, false, f.id);
  }
});
