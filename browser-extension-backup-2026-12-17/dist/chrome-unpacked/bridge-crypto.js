/**
 * Receibos de aprovação Ed25519 do "browser-agent.local".
 * O par de chaves nasce no navegador (WebCrypto), nunca sai em claro:
 * a chave pública é registrada no Mestre; a assinatura prova a vontade humana.
 * Storage e crypto são injetáveis (testes no Node usam webcrypto global).
 */

const ALGO = "Ed25519";
const CHAVES = { deviceId: null, publicKeyJwk: null, privateKeyJwk: null };

/** true se o navegador suporta Ed25519 no WebCrypto. */
export async function ed25519Disponivel(cryptoImpl = globalThis.crypto) {
  try {
    await cryptoImpl.subtle.generateKey(ALGO, true, ["sign", "verify"]);
    return true;
  } catch {
    return false;
  }
}

function codifica(bytes) {
  const bin = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodifica(base64url) {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(base64 + "===".slice((base64.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Gera (uma vez) e carrega as chaves; devolve { deviceId, publicKeyJwk }. */
export async function iniciarChaves({ cryptoImpl = globalThis.crypto, storage = null } = {}) {
  const persistente = storage || (globalThis.chrome?.storage?.local ?? null);
  if (!persistente) throw new Error("Sem storage para guardar as chaves do receibo.");
  const salvo = (await persistente.get(["mestreBridgeKeys"]))?.mestreBridgeKeys;
  if (salvo?.deviceId && salvo?.publicKeyJwk && salvo?.privateKeyJwk) {
    Object.assign(CHAVES, salvo);
    return { deviceId: CHAVES.deviceId, publicKeyJwk: CHAVES.publicKeyJwk, criadas: false };
  }
  if (!await ed25519Disponivel(cryptoImpl)) {
    throw new Error("Este navegador não suporta Ed25519 no WebCrypto — aprovações de medium/high ficam bloqueadas (fail-closed).");
  }
  const par = await cryptoImpl.subtle.generateKey(ALGO, true, ["sign", "verify"]);
  const publicKeyJwk = await cryptoImpl.subtle.exportKey("jwk", par.publicKey);
  const privateKeyJwk = await cryptoImpl.subtle.exportKey("jwk", par.privateKey);
  const deviceId = `bridge-${codifica(cryptoImpl.getRandomValues(new Uint8Array(8)))}`;
  Object.assign(CHAVES, { deviceId, publicKeyJwk, privateKeyJwk });
  await persistente.set({ mestreBridgeKeys: CHAVES });
  return { deviceId, publicKeyJwk, criadas: true };
}

/** Monta e assina o receibo: acao|argsHash|nonce|timestamp (Ed25519). */
export async function assinarReceibo(acao, argsHash, { cryptoImpl = globalThis.crypto, nonce = null, agora = new Date() } = {}) {
  if (!CHAVES.deviceId || !CHAVES.privateKeyJwk) throw new Error("Chaves do receibo ausentes; chame iniciarChaves().");
  const usadaNonce = nonce || codifica(cryptoImpl.getRandomValues(new Uint8Array(16)));
  const timestamp = (agora instanceof Date ? agora : new Date(agora)).toISOString();
  const mensagem = `${acao}|${argsHash}|${usadaNonce}|${timestamp}`;
  const chave = await cryptoImpl.subtle.importKey("jwk", CHAVES.privateKeyJwk, { name: ALGO }, false, ["sign"]);
  const assinatura = await cryptoImpl.subtle.sign("Ed25519", chave, new TextEncoder().encode(mensagem));
  return {
    deviceId: CHAVES.deviceId,
    acao,
    argsHash,
    nonce: usadaNonce,
    timestamp,
    assinatura: codifica(assinatura),
  };
}
