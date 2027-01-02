/**
 * Supabase Authentication Tools for Mestre do PC V10/V11
 *
 * Tools para gerenciamento de sessão Supabase:
 * - supabase_signout: Sign out from current Supabase session
 * - supabase_get_session: Get current session info
 *
 * Segurança:
 * - Usa as credenciais do .env.local (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
 * - Operation não destrutiva por padrão
 * - Validado pelo launcher via X-Mestre-Client header
 */

import { supabase, SUPABASE_SCHEMA } from "../../v10/supabase-client.js";

/**
 * Sign out from the current Supabase session.
 * Invalidates the local session and clears auth state.
 *
 * @param {Object} _ - Empty input (no params needed)
 * @returns {Object} Result with success status and session info
 */
export async function supabase_signout(_ = {}) {
  try {
    // Sign out from Supabase - removes the session from localStorage
    // and clears the auth cookie
    const { error } = await supabase.auth.signOut();

    if (error) {
      // Even if Supabase API fails, try to clear local session
      // This is best-effort since the client might not have an active session
      await supabase.auth.signOut({ scope: "local" });
    }

    // Return success - the session is cleared locally
    return {
      ok: true,
      command: "supabase_signout",
      timestampUtc: new Date().toISOString(),
      session_cleared: true,
      message: "Sessão Supabase encerrada com sucesso."
    };
  } catch (err) {
    // Best-effort: try to clear anyway
    try {
      await supabase.auth.signOut();
    } catch (_) {
      // Ignore cleanup errors
    }
    return {
      ok: false,
      command: "supabase_signout",
      timestampUtc: new Date().toISOString(),
      error: err?.message || String(err),
      message: "Falha ao encerrar sessão Supabase."
    };
  }
}

/**
 * Get current Supabase session info.
 * Checks if there's an active session and returns user info.
 *
 * @param {Object} _ - Empty input (no params needed)
 * @returns {Object} Result with session status and user info
 */
export async function supabase_get_session(_ = {}) {
  try {
    // Get current session - this will be null if no active session
    const { data: { session }, error } = await supabase.auth.getSession();

    if (error) {
      return {
        ok: false,
        command: "supabase_get_session",
        timestampUtc: new Date().toISOString(),
        error: error?.message || String(error),
        hasSession: false,
        message: "Erro ao obter sessão."
      };
    }

    if (!session) {
      return {
        ok: true,
        command: "supabase_get_session",
        timestampUtc: new Date().toISOString(),
        hasSession: false,
        user: null,
        message: "Nenhuma sessão ativa."
      };
    }

    return {
      ok: true,
      command: "supabase_get_session",
      timestampUtc: new Date().toISOString(),
      hasSession: true,
      user: session.user ? {
        id: session.user.id,
        email: session.user.email,
        userId: session.user.id
      } : null,
      session: {
        accessToken: session.accessToken,
        expiresAt: session.expiresAt
      },
      message: "Sessão ativa."
    };
  } catch (err) {
    return {
      ok: false,
      command: "supabase_get_session",
      timestampUtc: new Date().toISOString(),
      error: err?.message || String(err),
      hasSession: false,
      message: "Falha ao verificar sessão."
    };
  }
}