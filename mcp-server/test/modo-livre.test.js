// Estado do Modo Livre: só na memória, desligado por padrão e sempre com prazo.
import test from "node:test";
import assert from "node:assert/strict";
import { criarModoLivre, prazoModoLivre } from "../../v10/security/modo-livre.js";

const MINUTO = 60 * 1000;

test("Modo Livre começa desligado", () => {
  assert.deepEqual(criarModoLivre().estado(), { enabled: false, expiresAt: null });
});

test("Modo Livre desliga sozinho quando o prazo vence", () => {
  let agora = 1_000_000;
  const modo = criarModoLivre({ ttlMs: 1000, now: () => agora });
  assert.deepEqual(modo.definir(true), { enabled: true, expiresAt: new Date(1_001_000).toISOString(), ttlMs: 1000 });

  agora += 999;
  assert.deepEqual(modo.estado(), { enabled: true, expiresAt: new Date(1_001_000).toISOString() });
  agora += 1;
  assert.deepEqual(modo.estado(), { enabled: false, expiresAt: null });
});

test("desligar o Modo Livre vale na hora", () => {
  const modo = criarModoLivre();
  modo.definir(true);
  assert.deepEqual(modo.definir(false), { enabled: false, expiresAt: null, ttlMs: 5 * MINUTO });
  assert.equal(modo.estado().enabled, false);
});

test("Modo Livre só aceita true ou false", () => {
  const modo = criarModoLivre();
  for (const valor of ["true", "false", 1, 0, {}, [], null, undefined]) {
    assert.throws(() => modo.definir(valor), TypeError, JSON.stringify(valor));
    assert.equal(modo.estado().enabled, false);
  }
});

test("prazo inválido vira 5 minutos e o teto é de 30", () => {
  for (const valor of [undefined, null, "", "  ", "5min", "abc", NaN, Infinity]) {
    assert.equal(prazoModoLivre(valor), 5 * MINUTO, String(valor));
  }
  assert.equal(prazoModoLivre("60000"), MINUTO);
  assert.equal(prazoModoLivre("99999999"), 30 * MINUTO);
  // Zero e negativo continuam valendo o mínimo de 1 ms, como antes.
  assert.equal(prazoModoLivre("0"), 1);
  assert.equal(prazoModoLivre("-5"), 1);
});
