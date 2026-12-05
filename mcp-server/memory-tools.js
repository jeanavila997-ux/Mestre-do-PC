export const memoryToolSchemas = [
  {
    name: "memory_remember",
    description: "Salva uma memória persistente, com escopo explícito e deduplicação.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["conversation", "command", "context", "note", "diagnostic", "config", "preference", "decision", "task", "fact"] },
        scope: { type: "string", enum: ["global", "user", "project", "agent", "session"] },
        title: { type: "string" },
        content: { type: "string" },
        userId: { type: "string" },
        projectId: { type: "string" },
        agentId: { type: "string" },
        sessionId: { type: "string" },
        importance: { type: "number", minimum: 0, maximum: 1 },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["content"],
    },
  },
  {
    name: "memory_search",
    description: "Busca memórias relevantes respeitando usuário, projeto, agente e sessão.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        userId: { type: "string" },
        projectId: { type: "string" },
        agentId: { type: "string" },
        sessionId: { type: "string" },
        limit: { type: "number", minimum: 1, maximum: 50 },
      },
      required: ["query"],
    },
  },
  {
    name: "memory_context",
    description: "Monta um pacote pequeno e priorizado de memória para uso em prompt.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        userId: { type: "string" },
        projectId: { type: "string" },
        agentId: { type: "string" },
        sessionId: { type: "string" },
        maxChars: { type: "number", minimum: 500, maximum: 12000 },
      },
      required: ["query"],
    },
  },
  {
    name: "memory_list",
    description: "Lista memórias por tipo e escopo com paginação.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string" },
        scope: { type: "string" },
        userId: { type: "string" },
        projectId: { type: "string" },
        agentId: { type: "string" },
        sessionId: { type: "string" },
        limit: { type: "number", minimum: 1, maximum: 200 },
        offset: { type: "number", minimum: 0 },
      },
    },
  },
  {
    name: "memory_update",
    description: "Atualiza campos permitidos de uma memória.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        content: { type: "string" },
        type: { type: "string" },
        importance: { type: "number", minimum: 0, maximum: 1 },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["id"],
    },
  },
  {
    name: "memory_forget",
    description: "Apaga logicamente uma memória e registra a operação na auditoria.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "memory_export",
    description: "Exporta um backup das memórias em JSON, CSV ou TXT.",
    inputSchema: {
      type: "object",
      properties: {
        format: { type: "string", enum: ["json", "csv", "txt"] },
        type: { type: "string" },
        scope: { type: "string" },
      },
    },
  },
];

const MEMORY_TOOL_NAMES = new Set(memoryToolSchemas.map((tool) => tool.name));

export function isMemoryTool(name) {
  return MEMORY_TOOL_NAMES.has(name);
}

function queryString(args, keys) {
  const params = new URLSearchParams();
  for (const key of keys) {
    if (args?.[key] !== undefined && args[key] !== "") params.set(key === "query" ? "q" : key, String(args[key]));
  }
  return params.toString();
}

export async function callMemoryTool(name, args, { baseUrl, headers }) {
  let path;
  let method = "GET";
  let body;
  if (name === "memory_remember") {
    path = "/memories/create";
    method = "POST";
    body = { ...args, metadata: { tags: args?.tags || [], importance: args?.importance, source: "mcp" } };
  } else if (name === "memory_search") {
    path = `/memories/search?${queryString(args, ["query", "userId", "projectId", "agentId", "sessionId", "limit"])}`;
  } else if (name === "memory_context") {
    path = `/memories/context?${queryString(args, ["query", "userId", "projectId", "agentId", "sessionId", "maxChars"])}`;
  } else if (name === "memory_list") {
    path = `/memories/list?${queryString(args, ["type", "scope", "userId", "projectId", "agentId", "sessionId", "limit", "offset"])}`;
  } else if (name === "memory_update") {
    path = `/memories/update/${encodeURIComponent(args.id)}`;
    method = "PUT";
    body = args;
  } else if (name === "memory_forget") {
    path = `/memories/delete/${encodeURIComponent(args.id)}`;
    method = "DELETE";
  } else if (name === "memory_export") {
    path = `/memories/export?${queryString({ format: args?.format || "json", ...args }, ["format", "type", "scope"])}`;
  } else {
    throw new Error(`Tool de memória desconhecida: ${name}`);
  }

  const response = await fetch(baseUrl + path, {
    method,
    headers: headers(body ? { "Content-Type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  if (!response.ok) {
    let message = text;
    try { message = JSON.parse(text).error || text; } catch { /* resposta não JSON */ }
    return { isError: true, content: [{ type: "text", text: `Falha na memória: ${message}` }] };
  }
  return { content: [{ type: "text", text }] };
}
