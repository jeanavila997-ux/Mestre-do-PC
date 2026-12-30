// Aspas tipográficas: o PowerShell trata ‘ ’ ‚ ‛ como ' e “ ” „ ‟ como ".
// Uma regex de lista negada ([^'"...]) deixa esses caracteres passarem e o
// valor fecha a string do template (ex.: x’+(Start-Process calc)+’).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { OperationRegistry, validateParam } from "../operation-registry.js";

const catalog = JSON.parse(readFileSync(new URL("../allowed-operations.json", import.meta.url), "utf8"));
// Força enabled: operação desativada responde erro antes de validar params e
// mascararia o teste.
const registry = new OperationRegistry({
  ...catalog,
  operations: catalog.operations.map((op) => ({ ...op, enabled: true })),
  templates: catalog.templates.map((t) => ({ ...t, enabled: true })),
});
const templates = catalog.templates.filter((t) => typeof t.pattern === "string" && t.params);

const QUOTES = ["\u2018", "\u2019", "\u201A", "\u201B", "\u201C", "\u201D", "\u201E", "\u201F"];
const DASHES = ["\u2013", "\u2014", "\u2015"];
// \t e \n são aceitos de propósito (multilinha); o teste de contrato abaixo exige aspas simples.
const CONTROLS = ["\r", "\u0000"];

function payloadsFor(char) {
  return [
    `x${char}+(Start-Process calc)+${char}`,
    `C:\\a${char}; Start-Process calc; ${char}`,
    `teste ${char}`,
  ];
}

test("validateParam rejeita aspas tipográficas, travessões e controles mesmo com regex permissiva", () => {
  for (const char of [...QUOTES, ...DASHES, ...CONTROLS]) {
    assert.equal(validateParam("p", `abc${char}def`, ".{1,200}"), null, `U+${char.codePointAt(0).toString(16)} passou`);
  }
  assert.equal(validateParam("p", "busca normal", ".{1,200}"), "busca normal");
});

test("nenhum template aceita aspas tipográficas via {id, params}", () => {
  for (const tpl of templates) {
    for (const key of Object.keys(tpl.params)) {
      for (const char of QUOTES) {
        for (const value of payloadsFor(char)) {
          const params = {};
          // Demais params com valor neutro válido não importa: o inválido já barra.
          for (const k of Object.keys(tpl.params)) params[k] = k === key ? value : "x";
          const resolved = registry.resolve({ id: tpl.id, params });
          assert.match(resolved.error || "", /Parâmetro inválido/, `${tpl.id}.${key} aceitou ${JSON.stringify(value)}`);
        }
      }
    }
  }
});

test("nenhum template aceita aspas tipográficas via {cmd} literal", () => {
  for (const tpl of templates) {
    const keys = Object.keys(tpl.params);
    for (const key of keys) {
      for (const char of QUOTES) {
        let cmd = tpl.pattern;
        for (const k of keys) {
          const value = k === key ? `x${char}+(Start-Process calc)+${char}` : "x";
          cmd = cmd.split(`{{${k.toUpperCase()}}}`).join(value);
        }
        const resolved = registry.resolve({ cmd });
        assert.ok(resolved.error && !/desativada/.test(resolved.error), `${tpl.id}.${key} aceitou cmd literal com U+${char.codePointAt(0).toString(16)}`);
      }
    }
  }
});

test("buscas, URL, VirusTotal e Wi-Fi seguem aceitando valores legítimos", () => {
  const ok = [
    ["busca_google", { termo: "preço da arroba do boi gordo 2026" }],
    ["busca_wikipedia", { termo: "C++ / Rust: comparação" }],
    ["busca_abrir_url", { url: "https://pt.wikipedia.org/wiki/Nelore_(raça)?a=1&b=2#topo" }],
    ["vt_file_scan", { path: "C:\\Users\\Jean\\Downloads\\instalador (1).exe" }],
    ["wifi_netsh_key_clear", { ssid: "Fazenda São José 5G" }],
  ];
  for (const [id, params] of ok) {
    const resolved = registry.resolve({ id, params });
    assert.equal(resolved.error, undefined, `${id} recusou valor legítimo: ${resolved.error}`);
  }
});

test("buscas não aceitam aspas ASCII nem metacaracteres de PowerShell", () => {
  for (const termo of ["a'b", 'a"b', "a`b", "a$b", "a;b", "a|b", "a(b)", "a{b}"]) {
    assert.ok(registry.resolve({ id: "busca_google", params: { termo } }).error, `busca_google aceitou ${termo}`);
  }
});

test("validateParam bloqueia metacaracteres de shell sem quebrar URLs", async () => {
  const { validateParam } = await import("../operation-registry.js");
  for (const c of ["$", "`", "|", "<", ">", "'"]) {
    assert.equal(validateParam("x", `a${c}b`, ".*"), null, `aceitou ${c}`);
  }
  const url = "https://pt.wikipedia.org/wiki/Nelore?a=1&b=2;c#topo";
  assert.equal(validateParam("url", url, "https?://.*"), url);
});

test("template que aceita \\n ou \\t só usa o parâmetro entre aspas simples", () => {
  for (const tpl of templates) {
    for (const [key, regex] of Object.entries(tpl.params)) {
      const multilinha = ["a\nb", "a\tb", "C:\\a\nb"].some((v) => validateParam(key, v, regex) !== null);
      if (!multilinha) continue;
      for (const m of tpl.pattern.matchAll(new RegExp(`\\{\\{${key}\\}\\}|§${key}§`, "g"))) {
        let aspa = null;
        for (const c of tpl.pattern.slice(0, m.index)) {
          if (!aspa && (c === "'" || c === '"')) aspa = c;
          else if (c === aspa) aspa = null;
        }
        assert.equal(aspa, "'", `${tpl.id}.${key} aceita quebra de linha fora de aspas simples`);
      }
    }
  }
});
