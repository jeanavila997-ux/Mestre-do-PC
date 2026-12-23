// O cartão de aprovação precisa mostrar o que a pessoa está liberando.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const codigo = await readFile(new URL("../../v10/aprovacoes-ui.js", import.meta.url), "utf8");

/** Roda o script da tela com um DOM mínimo e devolve o texto de cada cartão. */
async function textosDosCartoes(pendentes) {
  const criar = () => ({
    children: [], textContent: "", className: "", hidden: false,
    addEventListener() {},
    append(...nos) { this.children.push(...nos); },
    replaceChildren() { this.children = []; },
  });
  const caixa = criar();
  vm.runInNewContext(codigo, {
    document: { getElementById: () => caixa, createElement: criar },
    fetch: async () => ({ ok: true, json: async () => ({ pendentes }) }),
    setInterval() {},
  });
  await new Promise((resolve) => setImmediate(resolve));
  return caixa.children.map((cartao) => cartao.children[0].textContent);
}

test("aprovação do Desktop Commander mostra a ferramenta e todos os argumentos", async () => {
  const [texto] = await textosDosCartoes([{
    id: "a1",
    action: "desktop_commander",
    args: { ferramenta: "desktop__start_process", argumentos: { command: "Get-Date", timeout_ms: 1000 } },
    requester: "mcp",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  }]);
  assert.match(texto, /Desktop Commander/);
  assert.match(texto, /start_process/);
  assert.match(texto, /Get-Date/);
  assert.match(texto, /1000/);
});
