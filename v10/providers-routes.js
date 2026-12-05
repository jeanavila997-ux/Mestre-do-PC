// Rotas /providers* — seção "Chaves de API & Provedores" (somente 127.0.0.1)
import { checkPromptInjection } from "../mcp-server/security.js";
import { auditLog, AuditLevel } from "../mcp-server/audit-logger.js";
import { listProviders, createProvider, deleteProvider, updateProvider, setDefault, testProvider, listModels, chat, chatStream } from "./providers/index.js";

function blockedInjection(messages) {
  const list = Array.isArray(messages) ? messages : [];
  const lastUser = [...list].reverse().find((m) => m?.role === "user");
  if (!lastUser) return null;
  if (typeof lastUser.content !== "string") return { error: "Conteúdo da mensagem deve ser texto." };
  const verdict = checkPromptInjection(lastUser.content);
  if (verdict.classification !== "malicioso") return null;
  return {
    error: "Mensagem bloqueada: padrão de prompt injection detectado.",
    classification: verdict.classification,
    score: verdict.score,
    details: verdict.details,
  };
}

function isLoopback(req) {
  const a = req.socket?.remoteAddress || "";
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}

export async function handleProviderRoutes(req, res, url, { sendJson, readBody, allowedOrigin, isAuthorized }) {
  const path = url.pathname;
  if (!(path === "/providers" || path.startsWith("/providers/"))) return false;
  if (!isLoopback(req)) { sendJson(res, 403, { error: "Somente localhost." }, allowedOrigin); return true; }
  if (typeof isAuthorized !== "function" || !isAuthorized(req)) {
    sendJson(res, 403, { error: "Cliente não autorizado." }, allowedOrigin);
    return true;
  }
  try {
    if (path === "/providers" && req.method === "GET") return sendJson(res, 200, listProviders(), allowedOrigin), true;
    if (path === "/providers" && req.method === "POST") {
      const b = await readBody(req, 64 * 1024);
      const criado = createProvider(b);
      const card = criado.providers.find((p) => p.id === criado.id);
      let host = "";
      try { host = new URL(card?.baseUrl || "").host; } catch { /* host opcional na auditoria */ }
      // Auditoria sem segredo: registra id/nome/host, nunca a chave.
      await auditLog(AuditLevel.SECURITY, "provider_create", {
        id: criado.id, nome: String(b?.name || "").slice(0, 80), host,
        comChave: Boolean(b?.apiKey), padrao: criado.defaultProvider === criado.id,
      }, req.headers["x-mestre-client"] || "unknown");
      return sendJson(res, 201, criado, allowedOrigin), true;
    }
    if (path === "/providers/default" && req.method === "POST") {
      const b = await readBody(req, 16 * 1024); return sendJson(res, 200, setDefault(b.id), allowedOrigin), true;
    }
    if (path === "/providers/chat" && req.method === "POST") {
      const b = await readBody(req, 4 * 1024 * 1024);
      const blocked = blockedInjection(b.messages);
      if (blocked) return sendJson(res, 400, blocked, allowedOrigin), true;
      if (b.stream) { await chatStream(b.messages || [], res, b); return true; }
      return sendJson(res, 200, await chat(b.messages || [], b), allowedOrigin), true;
    }
    const m = path.match(/^\/providers\/([\w-]+)(?:\/(test|models))?$/);
    if (m) {
      const [, id, action] = m;
      if (action === "test" && req.method === "POST") return sendJson(res, 200, await testProvider(id), allowedOrigin), true;
      if (action === "models") return sendJson(res, 200, { models: await listModels(id) }, allowedOrigin), true;
      if (!action && req.method === "POST") {
        const b = await readBody(req, 64 * 1024);
        const antes = listProviders().providers.find((p) => p.id === id);
        const atualizado = updateProvider(id, b);
        await auditLog(AuditLevel.SECURITY, "provider_update", {
          id, baseUrlMudou: Boolean(b?.baseUrl) && b.baseUrl !== antes?.baseUrl,
          chaveDefinida: typeof b?.apiKey === "string" && Boolean(b.apiKey),
          chaveApagada: b?.clearKey === true, reset: b?.reset === true,
          habilitado: typeof b?.enabled === "boolean" ? b.enabled : undefined,
        }, req.headers["x-mestre-client"] || "unknown");
        return sendJson(res, 200, atualizado, allowedOrigin), true;
      }
      if (!action && req.method === "DELETE") {
        const removido = deleteProvider(id);
        await auditLog(AuditLevel.SECURITY, "provider_delete", { id }, req.headers["x-mestre-client"] || "unknown");
        return sendJson(res, 200, removido, allowedOrigin), true;
      }
    }
    sendJson(res, 404, { error: "Rota não encontrada" }, allowedOrigin); return true;
  } catch (e) {
    if (res.headersSent) {
      try { res.end(); } catch { /* stream já iniciado */ }
      return true;
    }
    sendJson(res, 400, { error: e.message }, allowedOrigin); return true;
  }
}
