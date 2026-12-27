import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  PROVIDER_ID, VERSAO_MANIFESTO, capacidades, buscarCapability,
  canonicalArgs, hashDeArgs, validaEntrada, exigeAprovacao,
} from "./capabilities.js";
import {
  assinarReceibo, iniciarChaves, ed25519Disponivel,
} from "./bridge-crypto.js";

const storage = (() => {
  const data = new Map();
  return { get: async (k) => Object.fromEntries([].concat(k).map((x) => [x, data.get(x)])), set: async (o) => { for (const [k, v] of Object.entries(o)) data.set(k, v); } };
})();

test("manifesto: provider, versão, unique ids e política medium/high => aprovação", () => {
  assert.equal(PROVIDER_ID, "browser-agent.local");
  assert.equal(VERSAO_MANIFESTO, "1.1.0"); // 1.1.0: +5 capacidades de produtividade (27/12)
  const lista = capacidades();
  assert.equal(lista.length, 15);
  const ids = new Set(lista.map((c) => c.id));
  for (const esperado of ["browser.read_semantic", "bridge.save_local_file", "memory.store_web_fact", "agent.session.omp"]) {
    assert.ok(ids.has(esperado), `falta ${esperado}`);
  }
  for (const c of lista) {
    assert.equal(c.requiredApproval, c.riskLevel !== "low", `política em ${c.id}`);
    assert.ok(["low", "medium", "high"].includes(c.riskLevel));
  }
});

test("busca, política e validação de entrada", () => {
  const read = buscarCapability("browser.read_semantic");
  assert.equal(exigeAprovacao(read), false);
  assert.deepEqual(validaEntrada(read, { mode: "main_content" }), []);
  assert.ok(validaEntrada(read, { mode: "deleta_tudo" }).length > 0, "enum deve rechazar");
  assert.ok(validaEntrada(read, {}).some((e) => /mode/.test(e)), "required obrigatório");

  const fato = buscarCapability("memory.store_web_fact");
  assert.equal(exigeAprovacao(fato), false);
  assert.deepEqual(validaEntrada(fato, { fact: "x", source_url: "https://a.b", importance: 3 }), []);
  assert.ok(validaEntrada(fato, { fact: "x", source_url: "https://a.b", importance: 9 }).length > 0);
  assert.equal(buscarCapability("nada.ver"), null);

  const clicar = buscarCapability("browser.click_element");
  assert.equal(exigeAprovacao(clicar), true);
  assert.equal(buscarCapability("bridge.save_local_file").riskLevel, "high");
});

test("hash canônico: chaves fora de ordem produzem o MESMO hash (contrato com o launcher)", () => {
  const a = hashDeArgs(new Object({ selector: "#email", text: "oi" }), {});
  const b = hashDeArgs(new Object({ text: "oi", selector: "#email" }), {});
  return Promise.all([a, b]).then(([h1, h2]) => assert.equal(h1, h2));
});

/* ---------- recebe Ed25519 (WebCrypto do Node) ---------- */

test("Ed25519: disponível, chaves persistem, receibo assina e a forma do receipto é estável", async () => {
  assert.equal(await ed25519Disponivel(webcrypto), true);
  const primeira = await iniciarChaves({ cryptoImpl: webcrypto, storage });
  assert.equal(primeira.criadas, true);
  const segunda = await iniciarChaves({ cryptoImpl: webcrypto, storage });
  assert.equal(segunda.criadas, false);
  assert.deepEqual(segunda.publicKeyJwk, primeira.publicKeyJwk);
  const hash = await hashDeArgs({ content: "x", format: "md", path: "a/b.md" }, { cryptoImpl: webcrypto });
  const receibo = await assinarReceibo("bridge.save_local_file", hash, { cryptoImpl: webcrypto, nonce: "nonce-fixo" });
  assert.equal(receibo.acao, "bridge.save_local_file");
  assert.equal(receibo.argsHash, hash);
  assert.equal(receibo.nonce, "nonce-fixo");
  assert.match(receibo.assinatura, /^[A-Za-z0-9_-]+$/);
  const receibo2 = await assinarReceibo("browser.click_element", hash, { cryptoImpl: webcrypto, nonce: "n2", agora: new Date("2026-01-01T00:00:00Z") });
  assert.equal(receibo2.timestamp, "2026-01-01T00:00:00.000Z");
});
