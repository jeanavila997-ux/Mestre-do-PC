// Estado do Modo Livre (PowerShell fora da whitelist).
//
// Vive só na memória do launcher: começa desligado a cada início e nada em disco
// ou no ambiente o liga. O estado é um único prazo, então não existe "ligado sem
// validade": sem prazo no futuro, está desligado.

export const MODO_LIVRE_TTL_PADRAO_MS = 5 * 60 * 1000;
export const MODO_LIVRE_TTL_MAXIMO_MS = 30 * 60 * 1000;

/** Prazo em ms, entre 1 ms e o teto. O que não for número vira o padrão. */
export function prazoModoLivre(valor) {
  const texto = String(valor ?? "").trim();
  const ms = Number(texto);
  if (!texto || !Number.isFinite(ms)) return MODO_LIVRE_TTL_PADRAO_MS;
  return Math.min(Math.max(ms, 1), MODO_LIVRE_TTL_MAXIMO_MS);
}

export function criarModoLivre({ ttlMs, now = () => Date.now() } = {}) {
  const prazo = prazoModoLivre(ttlMs);
  let expiraEm = 0;

  function estado() {
    const enabled = now() < expiraEm;
    return { enabled, expiresAt: enabled ? new Date(expiraEm).toISOString() : null };
  }

  return {
    estado,
    /** Aceita só true ou false: outro tipo é erro de quem chamou. */
    definir(ligar) {
      if (typeof ligar !== "boolean") throw new TypeError("O Modo Livre só aceita true ou false.");
      expiraEm = ligar ? now() + prazo : 0;
      return { ...estado(), ttlMs: prazo };
    },
  };
}
