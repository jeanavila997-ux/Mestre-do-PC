import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  criarAdminAuth,
  cookieSairSessao,
  cookieSessao,
  hashSenha,
  tokenDoCookie,
  verificarSenha,
} from "./admin-auth.js";

function ambiente(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), "mestre-admin-"));
  let agora = 1_000_000;
  const auth = criarAdminAuth({
    arquivo: join(dir, "admin.json"),
    now: () => agora,
    ...extra,
  });
  return {
    auth,
    arquivo: join(dir, "admin.json"),
    avancar: (ms) => { agora += ms; },
    limpar: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test("hash scrypt confere a senha certa e recusa a errada", async () => {
  const registro = await hashSenha("senha-forte-123");
  assert.equal(await verificarSenha("senha-forte-123", registro), true);
  assert.equal(await verificarSenha("senha-errada-999", registro), false);
});

test("senha curta é recusada na criação", async () => {
  await assert.rejects(hashSenha("curta"), /pelo menos 10/);
});

test("o arquivo guarda hash e nunca a senha em texto", async () => {
  const env = ambiente();
  try {
    await env.auth.definirSenha("jean", "senha-forte-123");
    const bruto = readFileSync(env.arquivo, "utf8");
    assert.ok(!bruto.includes("senha-forte-123"));
    assert.match(bruto, /"algoritmo": "scrypt"/);
  } finally {
    env.limpar();
  }
});

test("login certo gera sessão válida; sair a invalida", async () => {
  const env = ambiente();
  try {
    await env.auth.definirSenha("jean", "senha-forte-123");
    const r = await env.auth.entrar("senha-forte-123");
    assert.equal(r.ok, true);
    assert.equal(env.auth.verificar(r.token), true);
    env.auth.sair(r.token);
    assert.equal(env.auth.verificar(r.token), false);
  } finally {
    env.limpar();
  }
});

test("sessão expira após o prazo", async () => {
  const env = ambiente({ ttlMs: 60_000 });
  try {
    await env.auth.definirSenha("jean", "senha-forte-123");
    const r = await env.auth.entrar("senha-forte-123");
    env.avancar(60_001);
    assert.equal(env.auth.verificar(r.token), false);
  } finally {
    env.limpar();
  }
});

test("bloqueia depois de tentativas erradas e libera após a janela", async () => {
  const env = ambiente({ maxTentativas: 3, janelaBloqueioMs: 10_000 });
  try {
    await env.auth.definirSenha("jean", "senha-forte-123");
    for (let i = 0; i < 3; i++) {
      const r = await env.auth.entrar("errada-000000");
      assert.equal(r.ok, false);
    }
    const bloqueado = await env.auth.entrar("senha-forte-123");
    assert.equal(bloqueado.ok, false, "mesmo a senha certa fica bloqueada durante a janela");
    env.avancar(10_001);
    const liberado = await env.auth.entrar("senha-forte-123");
    assert.equal(liberado.ok, true);
  } finally {
    env.limpar();
  }
});

test("sem conta configurada, o login não entra", async () => {
  const env = ambiente();
  try {
    assert.equal(env.auth.estaConfigurado(), false);
    const r = await env.auth.entrar("qualquer-coisa-1");
    assert.equal(r.ok, false);
  } finally {
    env.limpar();
  }
});

test("trocar a senha derruba as sessões antigas", async () => {
  const env = ambiente();
  try {
    await env.auth.definirSenha("jean", "senha-forte-123");
    const r = await env.auth.entrar("senha-forte-123");
    await env.auth.definirSenha("jean", "outra-senha-456");
    assert.equal(env.auth.verificar(r.token), false);
  } finally {
    env.limpar();
  }
});

test("lê o cookie de sessão e monta cabeçalhos seguros", () => {
  assert.equal(tokenDoCookie("a=1; mestre_admin=abc%20def; b=2"), "abc def");
  assert.equal(tokenDoCookie("a=1"), "");
  const c = cookieSessao("tok123", 28800);
  assert.match(c, /HttpOnly/);
  assert.match(c, /SameSite=Strict/);
  assert.match(c, /Max-Age=28800/);
  assert.match(cookieSairSessao(), /Max-Age=0/);
});
