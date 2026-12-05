import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { validateScope, resolveScopePath, loadScopeFromPath, enforceScopeGate, stripScopeArgs } from "../tools/scope-validate.js";

const root = fileURLToPath(new URL("../../", import.meta.url));

function baseScope() {
  const now = Date.now();
  return {
    id: "lab-wifi-01",
    validFrom: new Date(now - 60_000).toISOString(),
    validUntil: new Date(now + 60_000).toISOString(),
    roe: { approved: true, ticket: "CHG-123" },
    allowedActions: ["wifi.recon.passive", "wifi.deauth.unicast"],
    targets: [{ ssid: "LabNet", bssid: "aa:bb:cc:dd:ee:ff" }],
  };
}

test("resolveScopePath bloqueia traversal e exige .json", () => {
  assert.throws(() => resolveScopePath("../segredo.json"), /traversal/);
  assert.throws(() => resolveScopePath("wifi/scope/lab.txt"), /\.json/);
  const ok = resolveScopePath("temp/lab-scope.json");
  assert.match(ok, /temp[\\/]lab-scope\.json$/);
});

test("validateScope inline válido retorna approved/activeNow true", async () => {
  const r = await validateScope({ scope: baseScope(), requestedAction: "wifi.recon.passive" });
  assert.equal(r.ok, true);
  assert.equal(r.valid, true);
  assert.equal(r.roe.approved, true);
  assert.equal(r.window.activeNow, true);
  assert.deepEqual(r.errors, []);
});

test("validateScope rejeita requestedAction fora do allowlist", async () => {
  const r = await validateScope({ scope: baseScope(), requestedAction: "wifi.wps.attack" });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /não permitida/.test(e)));
});

test("validateScope detecta janela expirada e roe não aprovado", async () => {
  const scope = baseScope();
  scope.validUntil = new Date(Date.now() - 5_000).toISOString();
  scope.roe = { approved: false };
  const r = await validateScope({ scope });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /expirado/.test(e)));
  assert.ok(r.errors.some((e) => /roe não aprovado/.test(e)));
});

test("validateScope rejeita campos com caracteres perigosos", async () => {
  const scope = baseScope();
  scope.id = "x'; rm";
  scope.targets = [{ ssid: "Casa`n", bssid: "aa:bb:cc:dd:ee:ff" }];
  const r = await validateScope({ scope });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /id\/name/.test(e)));
  assert.ok(r.errors.some((e) => /ssid inválido/.test(e)));
});

test("scopePath válido carrega arquivo dentro do projeto", async () => {
  const rel = "temp/test-scope-validate.json";
  const abs = join(root, rel);
  await mkdir(join(root, "temp"), { recursive: true });
  await writeFile(abs, JSON.stringify(baseScope()), "utf8");
  try {
    const loaded = await loadScopeFromPath(rel);
    assert.equal(typeof loaded.scope, "object");
    assert.match(loaded.absolutePath, /test-scope-validate\.json$/);

    const r = await validateScope({ scopePath: rel, requestedAction: "wifi.deauth.unicast" });
    assert.equal(r.ok, true);
    assert.equal(r.source, "file");
  } finally {
    await rm(abs, { force: true });
  }
});

test("scopePath inválido gera erro claro sem lançar", async () => {
  const r1 = await validateScope({ scopePath: "../fora.json" });
  assert.equal(r1.ok, false);
  assert.match(r1.reason, /traversal/);

  const r2 = await validateScope({ scopePath: "temp/nao-existe.json" });
  assert.equal(r2.ok, false);
  assert.match(r2.reason, /ENOENT|no such file/i);
});

test("sem scope e sem scopePath retorna erro de uso", async () => {
  const r = await validateScope({});
  assert.equal(r.ok, false);
  assert.match(r.reason, /scope/);
});

/* ---------- gate efetivo para operações destrutivas ---------- */

test("enforceScopeGate: sem escopo e sem gate ativo libera (não quebra uso atual)", async () => {
  const g = await enforceScopeGate({ args: { versionId: "1" }, action: "browser_sw_stop", enforce: false });
  assert.equal(g.required, false);
  assert.equal(g.allowed, true);
  assert.equal(g.report, null);
});

test("enforceScopeGate: sem escopo com gate ativo bloqueia (fail-closed)", async () => {
  const g = await enforceScopeGate({ args: { versionId: "1" }, action: "browser_sw_stop", enforce: true });
  assert.equal(g.required, true);
  assert.equal(g.allowed, false);
  assert.match(g.reason, /exige escopo/);
});

test("enforceScopeGate: escopo válido libera e escopo inválido bloqueia sempre", async () => {
  const ok = await enforceScopeGate({
    args: { scopePath: undefined, scope: baseScope() },
    action: "wifi.recon.passive",
    enforce: false,
  });
  assert.equal(ok.allowed, true);
  assert.equal(ok.report.valid, true);

  const expirado = baseScope();
  expirado.validUntil = new Date(Date.now() - 1000).toISOString();
  const bad = await enforceScopeGate({ args: { scope: expirado }, action: "wifi.recon.passive", enforce: false });
  assert.equal(bad.allowed, false, "escopo presente e inválido bloqueia mesmo com gate desligado");
  assert.match(bad.reason, /expirado/);
});

test("enforceScopeGate: ação fora do allowlist do escopo bloqueia", async () => {
  const g = await enforceScopeGate({ args: { scope: baseScope() }, action: "wifi.wps.attack", enforce: false });
  assert.equal(g.allowed, false);
  assert.match(g.reason, /não permitida/);
});

test("enforceScopeGate: 'scope' string (URL do SW) não é confundido com escopo", async () => {
  const g = await enforceScopeGate({
    args: { scope: "https://app.com/", port: 9222 },
    action: "browser_sw_unregister",
    enforce: false,
  });
  assert.equal(g.required, false);
  assert.equal(g.allowed, true);

  // com escopo de política em scopePolicy, passa a validar
  const g2 = await enforceScopeGate({
    args: { scope: "https://app.com/", scopePolicy: baseScope() },
    action: "wifi.recon.passive",
    enforce: false,
  });
  assert.equal(g2.required, true);
  assert.equal(g2.allowed, true);
});

test("stripScopeArgs remove só as chaves de política", () => {
  // scope string (URL do SW) é preservado
  assert.deepEqual(stripScopeArgs({ scope: "https://a/", port: 9222 }), { scope: "https://a/", port: 9222 });
  // scope objeto (política) é removido, junto com scopePath e scopePolicy
  assert.deepEqual(stripScopeArgs({ scope: { id: "x" }, scopePath: "a.json", scopePolicy: { id: "y" }, path: "C:/f" }), { path: "C:/f" });
  assert.deepEqual(stripScopeArgs({}), {});
});
