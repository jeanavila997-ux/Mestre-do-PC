#!/usr/bin/env node

/**
 * Rotas de API para Gestão de Memórias - Mestre do PC V10/V11
 * Integração com o launcher.js
 */

import { 
  createMemory, 
  listMemories, 
  getMemory, 
  updateMemory, 
  deleteMemory, 
  exportMemories, 
  importMemories,
  searchRelevantMemories,
  context,
  extractMemory,
  getMemoryStats,
  refactorMemories,
} from "./memory-manager.js";

function readContext(url) {
  const value = {};
  for (const key of ["userId", "agentId", "projectId", "sessionId", "scope"]) {
    if (url.searchParams.has(key)) value[key] = url.searchParams.get(key);
  }
  return value;
}

/**
 * Handler para rotas de memórias
 * @param {object} req - Request HTTP
 * @param {object} res - Response HTTP
 * @param {URL} url - URL parsed
 * @param {function} isAuthorized - Função de autorização
 * @param {string} allowedOrigin - Origem permitida
 * @returns {boolean} true se a rota foi tratada
 */
export async function handleMemoryRoutes(req, res, url, { isAuthorized, allowedOrigin }) {
  const path = url.pathname;
  
  // POST /memories/create - Cria nova memória
  if (path === "/memories/create" && req.method === "POST") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const body = await readBody(req);
    const { content } = body;
    if (!content) {
      sendJsonResponse(res, 400, { error: "Conteúdo é obrigatório." }, allowedOrigin);
      return true;
    }
    try {
      const memory = await createMemory(body);
      sendJsonResponse(res, 201, { success: true, memory }, allowedOrigin);
    } catch (error) {
      sendJsonResponse(res, 400, { error: error.message }, allowedOrigin);
    }
    return true;
  }

  // GET /memories/list - Lista memórias com filtros
  if (path === "/memories/list" && req.method === "GET") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const filters = readContext(url);
    if (url.searchParams.has("type")) filters.type = url.searchParams.get("type");
    if (url.searchParams.has("tags")) filters.tags = url.searchParams.get("tags").split(",");
    if (url.searchParams.has("search")) filters.search = url.searchParams.get("search");
    if (url.searchParams.has("limit")) filters.limit = parseInt(url.searchParams.get("limit"));
    if (url.searchParams.has("offset")) filters.offset = parseInt(url.searchParams.get("offset"));
    if (url.searchParams.has("page")) filters.page = parseInt(url.searchParams.get("page"));
    const memories = await listMemories(filters);
    sendJsonResponse(res, 200, { success: true, memories }, allowedOrigin);
    return true;
  }

  // GET /memories/get/:id - Obtém memória por ID
  if (path.startsWith("/memories/get/") && req.method === "GET") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const id = path.split("/").pop();
    const memory = await getMemory(id, readContext(url));
    if (!memory) {
      sendJsonResponse(res, 404, { error: "Memória não encontrada." }, allowedOrigin);
      return true;
    }
    sendJsonResponse(res, 200, { success: true, memory }, allowedOrigin);
    return true;
  }

  // PUT /memories/update/:id - Atualiza memória
  if (path.startsWith("/memories/update/") && req.method === "PUT") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const id = path.split("/").pop();
    const body = await readBody(req);
    let memory;
    try {
      memory = await updateMemory(id, body, readContext(url));
    } catch (error) {
      sendJsonResponse(res, 400, { error: error.message }, allowedOrigin);
      return true;
    }
    if (!memory) {
      sendJsonResponse(res, 404, { error: "Memória não encontrada." }, allowedOrigin);
      return true;
    }
    sendJsonResponse(res, 200, { success: true, memory }, allowedOrigin);
    return true;
  }

  // DELETE /memories/delete/:id - Exclui memória
  if (path.startsWith("/memories/delete/") && req.method === "DELETE") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const id = path.split("/").pop();
    const deleted = await deleteMemory(id, readContext(url));
    sendJsonResponse(res, 200, { success: deleted, id }, allowedOrigin);
    return true;
  }

  // GET /memories/search - Busca memórias relevantes
  if (path === "/memories/search" && req.method === "GET") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const query = url.searchParams.get("q") || "";
    const limit = parseInt(url.searchParams.get("limit") || "5");
    const memories = await searchRelevantMemories({ query, limit, ...readContext(url) });
    sendJsonResponse(res, 200, { success: true, memories }, allowedOrigin);
    return true;
  }

  // GET /memories/context - Pacote pequeno e priorizado para o prompt
  if (path === "/memories/context" && req.method === "GET") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const result = await context({
      query: url.searchParams.get("q") || "",
      limit: parseInt(url.searchParams.get("limit") || "8"),
      maxChars: parseInt(url.searchParams.get("maxChars") || "4000"),
      ...readContext(url),
    });
    sendJsonResponse(res, 200, { success: true, ...result }, allowedOrigin);
    return true;
  }

  // POST /memories/extract - Extração automática conservadora
  if (path === "/memories/extract" && req.method === "POST") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    try {
      const result = await extractMemory(await readBody(req));
      sendJsonResponse(res, 200, { success: true, ...result }, allowedOrigin);
    } catch (error) {
      sendJsonResponse(res, 400, { error: error.message }, allowedOrigin);
    }
    return true;
  }

  // POST /memories/refactor - Refatora memórias com IA local (Ollama)
  if (path === "/memories/refactor" && req.method === "POST") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    try {
      const result = await refactorMemories(await readBody(req, 64 * 1024));
      sendJsonResponse(res, 200, { success: true, ...result }, allowedOrigin);
    } catch (error) {
      const offline = /ollama|abort/i.test(error.message || "");
      sendJsonResponse(res, offline ? 503 : 400, { success: false, error: error.message }, allowedOrigin);
    }
    return true;
  }

  // GET /memories/export - Exporta memórias (JSON, CSV, XLSX)
  if (path === "/memories/export" && req.method === "GET") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const format = url.searchParams.get("format") || "csv";
    const filters = readContext(url);
    if (url.searchParams.has("type")) filters.type = url.searchParams.get("type");
    if (url.searchParams.has("tags")) filters.tags = url.searchParams.get("tags").split(",");
    
    const exportData = await exportMemories(format, filters);
    res.writeHead(200, {
      "Content-Type": exportData.mimeType,
      "Content-Disposition": `attachment; filename="${exportData.filename}"`,
      "Access-Control-Allow-Origin": allowedOrigin,
      "Vary": "Origin",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(exportData.content);
    return true;
  }

  // POST /memories/import - Importa memórias (JSON, CSV, XLSX)
  if (path === "/memories/import" && req.method === "POST") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const body = await readBody(req, 10 * 1024 * 1024); // 10MB max
    const format = body.format || "json";
    const content = body.content;
    
    if (!content) {
      sendJsonResponse(res, 400, { error: "Conteúdo é obrigatório." }, allowedOrigin);
      return true;
    }
    
    const result = await importMemories(content, format);
    sendJsonResponse(res, 200, result, allowedOrigin);
    return true;
  }

  // GET /memories/stats - Estatísticas de memórias
  if (path === "/memories/stats" && req.method === "GET") {
    if (!isAuthorized(req)) {
      sendJsonResponse(res, 403, { error: "Não autorizado." }, allowedOrigin);
      return true;
    }
    const stats = getMemoryStats(readContext(url));
    
    sendJsonResponse(res, 200, { success: true, stats }, allowedOrigin);
    return true;
  }

  return false;
}

/**
 * Lê corpo da requisição
 */
async function readBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let buf = "";
    req.on("data", (c) => {
      buf += c;
      if (Buffer.byteLength(buf, "utf8") > maxBytes) {
        reject(new Error("Corpo da requisição excede o limite permitido."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(buf || "{}")); }
      catch { reject(new Error("JSON inválido.")); }
    });
    req.on("error", reject);
  });
}

/**
 * Envia resposta JSON
 */
function sendJsonResponse(res, status, data, allowOrigin) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Mestre-Client, X-Mestre-Mobile-Token, X-Mestre-Mcp-Token",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}
