/**
 * Rotas HTTP de Hardware / NitroSense para o painel web (127.0.0.1:7777).
 *
 *   GET  /api/hardware/sensores   → coletarSensores() (LHM/OHM/ACPI + CPU)
 *   GET  /api/nitrosense/status   → diagnostico() do NitroSense (licença/AUMID)
 *   POST /api/nitrosense/backup   → backupLicencas() (cópia local + manifesto)
 *
 * Somente leitura nas rotas GET; o backup é cópia de arquivo não destrutiva.
 * A AÇÃO de abrir o NitroSense NÃO está aqui: passa por POST /run com o id
 * `nitrosense_abrir` (whitelist, auditoria e limite de jobs do launcher).
 *
 * Este handler é montado no launcher ANTES do catch-all /api/* do
 * chat-integrado/api-routes.js. A autorização é a mesma `isAuthorized`.
 */

import { coletarSensores } from "../mcp-server/tools/pc-sensores.js";
import {
  diagnostico as nitrosenseDiagnostico,
  backupLicencas as nitrosenseBackup,
} from "../mcp-server/tools/nitrosense.js";

const MAX_BODY = 64 * 1024;

function send(res, status, data, origin) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": origin || "http://127.0.0.1:7777",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Mestre-Client, X-Mestre-Session, X-Mestre-Mcp-Token",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on("data", (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        failed = true;
        reject(Object.assign(new Error("Corpo da requisição excede o limite."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (failed) return;
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("JSON inválido."), { status: 400 }));
      }
    });
    req.on("error", (err) => {
      if (!failed) reject(err);
    });
  });
}

/**
 * @returns {Promise<boolean>} true quando a rota foi tratada (mesmo com erro).
 */
export async function handleHardwareRoutes(req, res, url, ctx) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const cuida =
    path === "/api/hardware/sensores" ||
    path.startsWith("/api/hardware/") ||
    path === "/api/nitrosense/status" ||
    path === "/api/nitrosense/backup" ||
    path.startsWith("/api/nitrosense/");

  if (!cuida) return false;

  const { isAuthorized, allowedOrigin } = ctx || {};
  if (typeof isAuthorized !== "function" || !isAuthorized(req)) {
    send(res, 403, { error: "Não autorizado." }, allowedOrigin);
    return true;
  }

  if (req.method === "OPTIONS") {
    send(res, 204, {}, allowedOrigin);
    return true;
  }

  try {
    if (path === "/api/hardware/sensores" && req.method === "GET") {
      const incluirTodos = url.searchParams.get("all") === "1";
      const tipos = url.searchParams.get("tipos");
      const listaTipos = tipos
        ? tipos.split(",").map((t) => t.trim()).filter(Boolean)
        : undefined;
      const report = await coletarSensores({ incluirTodos, tipos: listaTipos });
      send(res, 200, report, allowedOrigin);
      return true;
    }

    if (path === "/api/nitrosense/status" && req.method === "GET") {
      const report = await nitrosenseDiagnostico();
      send(res, 200, report, allowedOrigin);
      return true;
    }

    if (path === "/api/nitrosense/backup" && req.method === "POST") {
      const body = await readJsonBody(req).catch((err) => {
        const e = err instanceof Error ? err : new Error("body inválido");
        e.status = err?.status || 400;
        throw e;
      });
      const report = nitrosenseBackup({ destino: body?.destino });
      send(res, report.ok ? 200 : 409, report, allowedOrigin);
      return true;
    }

    send(res, 404, { error: "Rota de hardware/NitroSense não encontrada.", path }, allowedOrigin);
    return true;
  } catch (err) {
    const status = err?.status || 500;
    send(res, status, { error: String(err?.message || err) }, allowedOrigin);
    return true;
  }
}
