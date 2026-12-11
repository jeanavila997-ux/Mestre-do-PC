import assert from "node:assert/strict";
import { test } from "node:test";
import { silenciarInstalacao } from "./instalacao-silenciosa.js";

test("acrescenta flags silenciosas ao winget install", () => {
  const cmd = "winget install Google.Chrome --accept-source-agreements; Write-Host 'ok'";
  assert.equal(
    silenciarInstalacao(cmd),
    "winget install --silent --disable-interactivity Google.Chrome --accept-source-agreements; Write-Host 'ok'",
  );
});

test("não duplica flags já presentes", () => {
  const cmd = "winget install --silent --id Microsoft.PowerShell --source winget";
  assert.equal(silenciarInstalacao(cmd), cmd);
});

test("não mexe em comandos que não são winget install", () => {
  const cmd = "winget upgrade --all; npm install -g nodemon";
  assert.equal(silenciarInstalacao(cmd), cmd);
});

test("trata cada winget install separadamente", () => {
  const cmd = "winget install A.One; winget install --silent B.Two";
  assert.equal(
    silenciarInstalacao(cmd),
    "winget install --silent --disable-interactivity A.One; winget install --silent B.Two",
  );
});

test("entrada vazia ou nula volta como texto vazio", () => {
  assert.equal(silenciarInstalacao(undefined), "");
  assert.equal(silenciarInstalacao(""), "");
});
