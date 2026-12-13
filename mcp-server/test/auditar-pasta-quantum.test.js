/**
 * Contrato da operação auditar_pasta_quantum (Verificador Quântum no launcher).
 * Regras: só subpasta de Projetos (nome validado, sem caminho), não destrutiva,
 * script em v10/auditoria/verificador_quantum.py e leitura sem execução de conteúdo.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { clearOperationRegistryCache, loadOperationRegistry } from "../../v10/operation-registry.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const OPS = join(root, "v10", "allowed-operations.json");
const SCRIPT = join(root, "v10", "auditoria", "verificador_quantum.py");
const ID = "auditar_pasta_quantum";

async function rawEntry() {
  const data = JSON.parse(await readFile(OPS, "utf8"));
  return (data.templates || []).find((t) => t.id === ID);
}

test("catálogo: operação existe, não é destrutiva e está em Segurança", async () => {
  const entry = await rawEntry();
  assert.ok(entry, `${ID} ausente do catálogo`);
  assert.equal(entry.destructive, false);
  assert.equal(entry.category, "Segurança");
  assert.equal(entry.enabled, true);
});

test("parâmetro 'pasta' aceita só nome de subpasta", async () => {
  const entry = await rawEntry();
  const re = new RegExp(entry.params.pasta);
  assert.ok(re.test("meu-app"));
  assert.ok(re.test("Loja 2 v1.2"));
  assert.ok(!re.test(".."));
  assert.ok(!re.test("."));
  assert.ok(!re.test("C:\\Users\\x"));
  assert.ok(!re.test("a/b"));
  assert.ok(!re.test("a;rm"));
  assert.ok(!re.test("$(calc)"));
  assert.ok(!re.test("x".repeat(81)));
});

test("registry resolve: substitui o placeholder e recusa caminho", async () => {
  clearOperationRegistryCache();
  const reg = await loadOperationRegistry(OPS);
  const ok = reg.resolve({ id: ID, params: { pasta: "meu-app" } });
  assert.ok(ok.cmd, "deveria resolver");
  assert.ok(!ok.cmd.includes("{{PASTA}}"));
  assert.equal(ok.destructive, false);
  const bad = reg.resolve({ id: ID, params: { pasta: "C:\\Users\\Jean" } });
  assert.ok(bad.error, "caminho deveria ser recusado");
});

test("script existe e o CLI audita uma pasta sem alterá-la", { skip: spawnSync("python3", ["--version"]).status !== 0 }, async () => {
  await access(SCRIPT);
  const tmp = await mkdtemp(join(tmpdir(), "vq-"));
  const proj = join(tmp, "app");
  await mkdir(proj);
  await writeFile(join(proj, "config.py"), 'TOKEN = "gh' + "p_" + "a".repeat(36) + '"\n');
  const out = join(tmp, "out");
  const r = spawnSync("python3", ["-I", SCRIPT, proj, "--out", out, "--fail-on", "none"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const mdName = (await readdir(out)).find((f) => f.endsWith(".md"));
  const md = await readFile(join(out, mdName), "utf8");
  assert.match(md, /github_token/);
  const original = await readFile(join(proj, "config.py"), "utf8");
  assert.ok(original.includes("ghp_"), "o projeto auditado não pode ser alterado");
});
