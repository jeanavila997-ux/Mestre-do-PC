#!/usr/bin/env node

/**
 * opencode-routes.js — Rotas de leitura da integração OpenCode x Mestre.
 *
 * Endpoints (mesma autorização do /run):
 *   GET /opencode/status — estado dos arquivos do projeto, MCP e skills.
 *
 * Somente leitura: nunca grava configuração nem devolve tokens/segredos.
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { getOpenCodeStatus } from "./opencode-integration.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = join(__dirname, "..");

function jsonHeaders(origin) {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": origin || "",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Mestre-Client, X-Mestre-Mcp-Token, X-Mestre-Mobile-Token, X-Mestre-Session",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
}

function send(res, status, data, origin) {
  const payload = JSON.stringify(data);
  res.writeHead(status, { ...jsonHeaders(origin), "Content-Length": Buffer.byteLength(payload) });
  res.end(payload);
}

function launcherVersion() {
  try {
    const pkg = JSON.parse(readFileSync(join(PROJECT_DIR, "package.json"), "utf8"));
    return pkg.version || "";
  } catch {
    return "";
  }
}

export async function handleOpenCodeRoutes(req, res, url, ctx) {
  const { isAuthorized, allowedOrigin } = ctx;
  const path = url.pathname;
  if (!(path === "/opencode" || path.startsWith("/opencode/"))) return false;

  if (req.method === "OPTIONS") {
    res.writeHead(204, jsonHeaders(allowedOrigin));
    res.end();
    return true;
  }

  if (req.method === "GET" && (path === "/opencode/status" || path === "/opencode")) {
    if (!isAuthorized(req)) {
      send(res, 403, { ok: false, error: "Cliente não autorizado." }, allowedOrigin);
      return true;
    }
    const status = getOpenCodeStatus();
    send(res, 200, { ...status, launcher: { version: launcherVersion(), alive: true } }, allowedOrigin);
    return true;
  }

  return false;
}
