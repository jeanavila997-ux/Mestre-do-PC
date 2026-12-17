// Extensão v1.2.0: operações do launcher usadas pelas Ferramentas (F12 e OneNote).
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));

async function catalog() {
  return JSON.parse(await readFile(join(root, "v10", "allowed-operations.json"), "utf8"));
}

test("catálogo tem browser_enviar_f12 e browser_abrir_onenote, não destrutivos", async () => {
  const byId = new Map((await catalog()).operations.map((op) => [op.id, op]));
  for (const [id, action] of [["browser_enviar_f12", "enviar-f12"], ["browser_abrir_onenote", "abrir-onenote"]]) {
    const op = byId.get(id);
    assert.ok(op, `faltando ${id}`);
    assert.equal(op.category, "Navegador");
    assert.equal(op.destructive, false);
    assert.match(op.command, new RegExp(`browser-devtools\\.ps1'\\) -Action ${action}$`));
  }
});

test("browser-devtools.ps1 aceita as ações novas e só manda F12 para navegador", async () => {
  const s = await readFile(join(root, "scripts", "browser-devtools.ps1"), "utf8");
  assert.match(s, /'enviar-f12'/);
  assert.match(s, /'abrir-onenote'/);
  assert.match(s, /GetForegroundWindow/);
  assert.match(s, /-notin @\('msedge', 'chrome', 'firefox'/);
  assert.match(s, /SendKeys\('\{F12\}'\)/);
  assert.match(s, /https:\/\/www\.onenote\.com\/notebooks/);
});

test("manifestos da extensão em sintonia com o package.json, com content script só do Hacker News e host amplo só opcional", async () => {
  const pkg = JSON.parse(await readFile(join(root, "browser-extension", "package.json"), "utf8"));
  for (const name of ["manifest.json", "manifest-firefox.json"]) {
    const m = JSON.parse(await readFile(join(root, "browser-extension", name), "utf8"));
    assert.equal(m.version, pkg.version);
    assert.equal(m.content_scripts?.length, 1);
    assert.deepEqual(m.content_scripts[0].matches, ["https://news.ycombinator.com/*"]);
    assert.deepEqual(m.content_scripts[0].js, ["hn-search.js"]);
    assert.deepEqual(m.host_permissions, ["http://127.0.0.1:7777/*", "https://hn.algolia.com/*", "https://hacker-news.firebaseio.com/*"]);
    assert.ok(m.optional_host_permissions.includes("https://*/*"));
    assert.ok(m.permissions.includes("scripting") && m.permissions.includes("activeTab"));
  }
});

test("ids de operação usados pela extensão existem no catálogo", async () => {
  const c = await catalog();
  const ids = new Set([...c.operations.map((o) => o.id), ...c.templates.map((t) => t.id)]);
  const dir = join(root, "browser-extension");
  const files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith(".js") && !f.includes("node_modules"));
  const used = new Set();
  for (const f of files) {
    const src = await readFile(join(dir, f), "utf8");
    for (const m of src.matchAll(/runOperation\("([a-z0-9_]+)"\)/g)) used.add(m[1]);
  }
  assert.ok(used.size >= 2, `esperava >= 2 ids literais de runOperation; achei: ${[...used].join(", ") || "nenhum"}`);
  for (const id of used) assert.ok(ids.has(id), `extensão chama ${id}, que não está no catálogo`);
});
