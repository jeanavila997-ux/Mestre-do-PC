// Login de administrador local (dono do computador).
//
// Uma única conta. A senha nunca fica em texto puro: guardamos um hash scrypt
// com sal aleatório em data/admin.json. A sessão é um token aleatório em
// memória, com validade curta, enviado como cookie HttpOnly. Tentativas erradas
// são limitadas por janela de tempo para dificultar força bruta.

import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);
const KEYLEN = 64;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** Gera o registro salvo em disco: sal + hash, nunca a senha. */
export async function hashSenha(senha) {
  const texto = String(senha ?? "");
  if (texto.length < 10) throw new Error("A senha precisa ter pelo menos 10 caracteres.");
  const sal = randomBytes(16);
  const hash = await scrypt(texto, sal, KEYLEN, SCRYPT_OPTS);
  return {
    algoritmo: "scrypt",
    sal: sal.toString("base64"),
    hash: Buffer.from(hash).toString("base64"),
  };
}

/** Compara a senha digitada com o registro salvo, em tempo constante. */
export async function verificarSenha(senha, registro) {
  if (!registro || registro.algoritmo !== "scrypt") return false;
  const sal = Buffer.from(String(registro.sal || ""), "base64");
  const esperado = Buffer.from(String(registro.hash || ""), "base64");
  if (!sal.length || esperado.length !== KEYLEN) return false;
  const calculado = Buffer.from(await scrypt(String(senha ?? ""), sal, KEYLEN, SCRYPT_OPTS));
  return timingSafeEqual(calculado, esperado);
}

/**
 * Cria o gerenciador de login. `arquivo` guarda o registro da conta.
 * `now` pode ser trocado nos testes.
 */
export function criarAdminAuth({
  arquivo,
  ttlMs = 8 * 60 * 60 * 1000,
  maxTentativas = 5,
  janelaBloqueioMs = 15 * 60 * 1000,
  now = () => Date.now(),
} = {}) {
  const sessoes = new Map(); // token -> expiraEm
  const falhas = []; // timestamps de tentativas erradas recentes

  function lerRegistro() {
    if (!existsSync(arquivo)) return null;
    try {
      return JSON.parse(readFileSync(arquivo, "utf8"));
    } catch {
      return null;
    }
  }

  function gravarRegistro(registro) {
    mkdirSync(dirname(arquivo), { recursive: true });
    writeFileSync(arquivo, JSON.stringify({ ...registro, atualizadoEm: new Date(now()).toISOString() }, null, 2), { mode: 0o600 });
  }

  function bloqueado() {
    const limite = now() - janelaBloqueioMs;
    while (falhas.length && falhas[0] < limite) falhas.shift();
    return falhas.length >= maxTentativas;
  }

  function limparExpiradas() {
    for (const [token, expira] of sessoes) if (expira <= now()) sessoes.delete(token);
  }

  return {
    estaConfigurado() {
      return !!lerRegistro()?.hash;
    },

    async definirSenha(usuario, senha) {
      const registro = await hashSenha(senha);
      gravarRegistro({ usuario: String(usuario || "admin").slice(0, 60), ...registro });
      sessoes.clear();
      return { ok: true };
    },

    /** Devolve { ok, token?, expiraEm?, motivo? }. */
    async entrar(senha) {
      if (bloqueado()) return { ok: false, motivo: "Muitas tentativas. Aguarde alguns minutos." };
      const registro = lerRegistro();
      if (!registro?.hash) return { ok: false, motivo: "Conta de administrador ainda não criada." };
      const confere = await verificarSenha(senha, registro);
      if (!confere) {
        falhas.push(now());
        return { ok: false, motivo: "Senha incorreta." };
      }
      falhas.length = 0;
      const token = randomBytes(32).toString("base64url");
      const expiraEm = now() + ttlMs;
      sessoes.set(token, expiraEm);
      return { ok: true, token, expiraEm: new Date(expiraEm).toISOString() };
    },

    /** true se o token é uma sessão de administrador ainda válida. */
    verificar(token) {
      if (!token || typeof token !== "string") return false;
      limparExpiradas();
      const expira = sessoes.get(token);
      if (!expira) return false;
      return expira > now();
    },

    sair(token) {
      sessoes.delete(token);
      return { ok: true };
    },

    tentativasRecentes() {
      bloqueado();
      return falhas.length;
    },
  };
}

/** Lê o token da sessão a partir do header Cookie. */
export function tokenDoCookie(cookieHeader) {
  const partes = String(cookieHeader || "").split(";");
  for (const parte of partes) {
    const [nome, ...valor] = parte.trim().split("=");
    if (nome === "mestre_admin") return decodeURIComponent(valor.join("="));
  }
  return "";
}

/** Cookie de sessão: HttpOnly, SameSite=Strict, só para o launcher. */
export function cookieSessao(token, maxAgeSeg) {
  return `mestre_admin=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(maxAgeSeg)}`;
}

export function cookieSairSessao() {
  return "mestre_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0";
}
