// Conta de administrador de teste: arquivo temporário, nunca o data/admin.json real.
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarAdminAuth } from "../../../v10/security/admin-auth.js";

export const TEST_ADMIN_PASSWORD = "senha-de-teste-123";

const dir = mkdtempSync(join(tmpdir(), "mestre-admin-test-"));
mkdirSync(dir, { recursive: true });
const arquivo = join(dir, "admin.json");
await criarAdminAuth({ arquivo }).definirSenha("admin", TEST_ADMIN_PASSWORD);

/** Variável de ambiente que aponta o launcher para a conta de teste. */
export const ADMIN_TEST_ENV = { MESTRE_ADMIN_FILE: arquivo };

/** Entra como administrador e devolve o cookie de sessão. */
export async function adminCookie(base) {
  const res = await fetch(base + "/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ senha: TEST_ADMIN_PASSWORD }),
  });
  if (!res.ok) throw new Error(`Login de teste falhou (HTTP ${res.status}).`);
  const set = res.headers.get("set-cookie") || "";
  return set.split(";")[0];
}
