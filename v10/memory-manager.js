#!/usr/bin/env node

import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { access, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MEMORIES_DIR = process.env.MESTRE_MEMORIES_DIR || join(__dirname, "data", "memories");
const MEMORIES_FILE = join(MEMORIES_DIR, "chat-memories.json");
const DB_FILE = process.env.MESTRE_MEMORY_DB || join(MEMORIES_DIR, "memories.db");
const DEFAULT_USER_ID = "default";
const MAX_TITLE = 200;
const MAX_CONTENT = 20_000;
const MAX_PAGE_SIZE = 200;

// Refatoração de memórias com IA local (Ollama).
// Modelo padrão: llama3.2:3b (ollama.com/library — otimizado para sumarização,
// reescrita de prompts e multilíngue com português suportado oficialmente).
const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const REFACTOR_MODEL = process.env.MESTRE_MEMORY_MODEL || "llama3.2:3b";
const REFACTOR_TIMEOUT_MS = Math.max(5_000, Number(process.env.MESTRE_MEMORY_REFACTOR_TIMEOUT_MS) || 180_000);

export const MemoryType = Object.freeze({
  CONVERSATION: "conversation",
  COMMAND: "command",
  CONTEXT: "context",
  NOTE: "note",
  DIAGNOSTIC: "diagnostic",
  CONFIG: "config",
  PREFERENCE: "preference",
  DECISION: "decision",
  TASK: "task",
  FACT: "fact",
});

export const MemoryScope = Object.freeze({
  GLOBAL: "global",
  USER: "user",
  PROJECT: "project",
  AGENT: "agent",
  SESSION: "session",
});

const VALID_TYPES = new Set(Object.values(MemoryType));
const VALID_SCOPES = new Set(Object.values(MemoryScope));
const SECRET_PATTERNS = [
  /\bsk-[a-z0-9_-]{16,}\b/i,
  /\b(?:api[_ -]?key|token|senha|password|secret)\s*[:=]\s*\S+/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
];

let database;

function db() {
  if (database) return database;
  database = new DatabaseSync(DB_FILE);
  database.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  database.exec(`
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      agent_id TEXT,
      project_id TEXT,
      session_id TEXT,
      scope TEXT NOT NULL CHECK(scope IN ('global','user','project','agent','session')),
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      importance REAL NOT NULL DEFAULT 0.5,
      source TEXT NOT NULL DEFAULT 'chat',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_used_at TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      normalized_content TEXT NOT NULL,
      tamanho_gb REAL NOT NULL DEFAULT 0,
      peso_gb REAL NOT NULL DEFAULT 0,
      data_iniciada TEXT NOT NULL DEFAULT '',
      ultima_memoria TEXT NOT NULL DEFAULT '',
      usuario TEXT NOT NULL DEFAULT 'system',
      hora_execucao TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_memories_user_scope ON memories(user_id, scope);
    CREATE INDEX IF NOT EXISTS idx_memories_project ON memories(project_id);
    CREATE INDEX IF NOT EXISTS idx_memories_agent ON memories(agent_id);
    CREATE INDEX IF NOT EXISTS idx_memories_session ON memories(session_id);
    CREATE INDEX IF NOT EXISTS idx_memories_type ON memories(type);
    CREATE INDEX IF NOT EXISTS idx_memories_updated ON memories(updated_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_memories_dedupe
      ON memories(user_id, scope, IFNULL(project_id,''), IFNULL(agent_id,''), IFNULL(session_id,''), normalized_content)
      WHERE status = 'active';
    CREATE TABLE IF NOT EXISTS memory_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      memory_id TEXT,
      action TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memory_migrations (
      name TEXT PRIMARY KEY,
      completed_at TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}'
    );
  `);
  try {
    database.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
        memory_id UNINDEXED, title, content, content='memories', content_rowid='rowid'
      );
      CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
        INSERT INTO memories_fts(rowid, memory_id, title, content)
        VALUES (new.rowid, new.id, new.title, new.content);
      END;
      CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
        INSERT INTO memories_fts(memories_fts, rowid, memory_id, title, content)
        VALUES ('delete', old.rowid, old.id, old.title, old.content);
      END;
      CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
        INSERT INTO memories_fts(memories_fts, rowid, memory_id, title, content)
        VALUES ('delete', old.rowid, old.id, old.title, old.content);
        INSERT INTO memories_fts(rowid, memory_id, title, content)
        VALUES (new.rowid, new.id, new.title, new.content);
      END;
    `);
  } catch (error) {
    console.warn(`[MEMORIES] FTS5 indisponível; busca lexical simples será usada: ${error.message}`);
  }
  return database;
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeImportance(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0.5;
  return Math.max(0, Math.min(1, number > 1 ? number / 5 : number));
}

// Peso: a importância (0..1) vira multiplicador de 1x a 2x sobre o tamanho.
// Assim "peso" é a memória ponderada pela relevância, não uma cópia do tamanho.
function pesoPorImportancia(importance) {
  const valor = Number(importance);
  if (!Number.isFinite(valor)) return 0;
  return Math.max(0, Math.min(1, valor));
}

function cleanId(value, fallback = null) {
  if (value === undefined || value === null || value === "") return fallback;
  const clean = String(value).trim();
  if (!/^[a-zA-Z0-9_.:@-]{1,128}$/.test(clean)) throw new Error("Identificador de escopo inválido.");
  return clean;
}

function validateInput(input, { automatic = false } = {}) {
  const type = VALID_TYPES.has(input.type) ? input.type : MemoryType.NOTE;
  const scope = VALID_SCOPES.has(input.scope) ? input.scope : MemoryScope.USER;
  const content = String(input.content || input.text || "").trim();
  const title = String(input.title || content.slice(0, 80) || "Sem título").trim();
  if (!content) throw new Error("Conteúdo é obrigatório.");
  if (content.length > MAX_CONTENT) throw new Error(`Conteúdo excede ${MAX_CONTENT} caracteres.`);
  if (!title || title.length > MAX_TITLE) throw new Error(`Título deve ter até ${MAX_TITLE} caracteres.`);
  if (automatic && SECRET_PATTERNS.some((pattern) => pattern.test(content))) {
    throw new Error("Memória automática rejeitada por conter possível credencial ou segredo.");
  }

  const result = {
    id: cleanId(input.id, `mem_${randomUUID()}`),
    userId: cleanId(input.userId ?? input.user_id, DEFAULT_USER_ID),
    agentId: cleanId(input.agentId ?? input.agent_id),
    projectId: cleanId(input.projectId ?? input.project_id),
    sessionId: cleanId(input.sessionId ?? input.session_id),
    scope,
    type,
    title,
    content,
    importance: normalizeImportance(input.importance ?? input.metadata?.importance),
    source: String(input.source || input.metadata?.source || "chat").slice(0, 100),
    status: input.status === "archived" ? "archived" : "active",
    metadata: {
      ...(input.metadata && typeof input.metadata === "object" ? input.metadata : {}),
      tags: Array.isArray(input.tags ?? input.metadata?.tags)
        ? (input.tags ?? input.metadata.tags).map(String).slice(0, 20)
        : [],
    },
  };
  if (scope === MemoryScope.PROJECT && !result.projectId) throw new Error("projectId é obrigatório para escopo project.");
  if (scope === MemoryScope.AGENT && !result.agentId) throw new Error("agentId é obrigatório para escopo agent.");
  if (scope === MemoryScope.SESSION && !result.sessionId) throw new Error("sessionId é obrigatório para escopo session.");
  return result;
}

function audit(memoryId, action, details = {}) {
  db().prepare(
    "INSERT INTO memory_audit (memory_id, action, details_json, created_at) VALUES (?, ?, ?, ?)"
  ).run(memoryId, action, JSON.stringify(details), new Date().toISOString());
}

function rowToMemory(row) {
  if (!row) return null;
  let metadata = {};
  try { metadata = JSON.parse(row.metadata_json || "{}"); } catch { metadata = {}; }
  return {
    id: row.id,
    userId: row.user_id,
    agentId: row.agent_id,
    projectId: row.project_id,
    sessionId: row.session_id,
    scope: row.scope,
    type: row.type,
    title: row.title,
    content: row.content,
    importance: row.importance,
    source: row.source,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastUsedAt: row.last_used_at,
    // Novos campos
    tamanho_gb: row.tamanho_gb,
    peso_gb: row.peso_gb,
    data_iniciada: row.data_iniciada,
    ultima_memoria: row.ultima_memoria,
    usuario: row.usuario,
    hora_execucao: row.hora_execucao,
    metadata: {
      ...metadata,
      source: row.source,
      importance: row.importance,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  };
}

function matchesVisibility(memory, context = {}) {
  const userId = cleanId(context.userId ?? context.user_id, DEFAULT_USER_ID);
  if (memory.scope !== MemoryScope.GLOBAL && memory.userId !== userId) return false;
  if (memory.scope === MemoryScope.PROJECT) return Boolean(context.projectId && memory.projectId === context.projectId);
  if (memory.scope === MemoryScope.AGENT) return Boolean(context.agentId && memory.agentId === context.agentId);
  if (memory.scope === MemoryScope.SESSION) return Boolean(context.sessionId && memory.sessionId === context.sessionId);
  return true;
}

// Colunas extras da V11: contador de tamanho/peso (GB), datas, usuário e hora.
// Bancos criados antes disso não têm essas colunas e ALTER TABLE não é
// idempotente — por isso checamos PRAGMA table_info antes de adicionar e depois
// preenchemos só as linhas antigas (nunca sobrescreve valor já gravado).
const MEMORY_EXTRA_COLUMNS = [
  ["tamanho_gb", "REAL NOT NULL DEFAULT 0"],
  ["peso_gb", "REAL NOT NULL DEFAULT 0"],
  ["data_iniciada", "TEXT NOT NULL DEFAULT ''"],
  ["ultima_memoria", "TEXT NOT NULL DEFAULT ''"],
  ["usuario", "TEXT NOT NULL DEFAULT 'system'"],
  ["hora_execucao", "TEXT NOT NULL DEFAULT ''"],
];

function ensureMemoryColumns() {
  const existentes = new Set(db().prepare("PRAGMA table_info(memories)").all().map((coluna) => coluna.name));
  let adicionadas = 0;
  for (const [nome, definicao] of MEMORY_EXTRA_COLUMNS) {
    if (existentes.has(nome)) continue;
    db().exec(`ALTER TABLE memories ADD COLUMN ${nome} ${definicao}`);
    adicionadas += 1;
  }
  db().exec(`
    UPDATE memories SET
      data_iniciada = CASE WHEN IFNULL(data_iniciada,'') = '' THEN created_at ELSE data_iniciada END,
      ultima_memoria = CASE WHEN IFNULL(ultima_memoria,'') = '' THEN updated_at ELSE ultima_memoria END,
      hora_execucao = CASE WHEN IFNULL(hora_execucao,'') = '' THEN updated_at ELSE hora_execucao END,
      usuario = CASE WHEN IFNULL(usuario,'') IN ('', 'system') THEN user_id ELSE usuario END,
      tamanho_gb = CASE WHEN IFNULL(tamanho_gb, 0) = 0
        THEN ROUND(LENGTH(CAST(content AS BLOB)) / 1073741824.0, 9) ELSE tamanho_gb END,
      peso_gb = CASE WHEN IFNULL(peso_gb, 0) = 0
        THEN ROUND(LENGTH(CAST(content AS BLOB)) / 1073741824.0 * (1 + MIN(1, MAX(0, IFNULL(importance, 0)))), 9)
        ELSE peso_gb END
    WHERE IFNULL(data_iniciada,'') = '' OR IFNULL(ultima_memoria,'') = ''
       OR IFNULL(hora_execucao,'') = '' OR IFNULL(usuario,'') IN ('', 'system')
       OR IFNULL(tamanho_gb, 0) = 0 OR IFNULL(peso_gb, 0) = 0
  `);
  return adicionadas;
}

export async function initMemories() {
  await mkdir(MEMORIES_DIR, { recursive: true });
  db();
  ensureMemoryColumns();
  let imported = 0;
  let backup;

  if (!migrationCompleted("legacy-json-v1")) {
    try {
      await access(MEMORIES_FILE);
    } catch {
      await writeFile(MEMORIES_FILE, JSON.stringify({ memories: [], version: "1.0" }, null, 2), "utf8");
    }
    backup = join(MEMORIES_DIR, `chat-memories.backup-${Date.now()}.json`);
    await copyFile(MEMORIES_FILE, backup);
    const result = await importMemories(await readFile(MEMORIES_FILE, "utf8"), "json", { source: "legacy-json" });
    imported += result.count;
    markMigration("legacy-json-v1", result);
  }

  if (!migrationCompleted("chat-sqlite-v1")) {
    const legacyChatDb = process.env.MESTRE_CHAT_DB || join(__dirname, "data", "mestre-chat.db");
    let result = { count: 0, skipped: 0, errors: [] };
    if (existsSync(legacyChatDb) && legacyChatDb !== DB_FILE) {
      let sourceDb;
      try {
        sourceDb = new DatabaseSync(legacyChatDb, { readOnly: true });
        const table = sourceDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='memorias'").get();
        if (table) {
          const rows = sourceDb.prepare("SELECT id, titulo, conteudo, ativa, criada_em, atualizada_em FROM memorias").all();
          result = await importMemories(rows.map((row) => ({
            type: MemoryType.NOTE,
            scope: MemoryScope.USER,
            title: row.titulo,
            content: row.conteudo,
            source: "chat-sqlite",
            metadata: {
              legacyId: row.id,
              legacyActive: Boolean(row.ativa),
              legacyCreatedAt: row.criada_em,
              legacyUpdatedAt: row.atualizada_em,
            },
          })), "json");
          imported += result.count;
        }
      } catch (error) {
        result.errors.push(error.message);
      } finally {
        sourceDb?.close();
      }
    }
    markMigration("chat-sqlite-v1", result);
  }

  const total = db().prepare("SELECT COUNT(*) AS total FROM memories WHERE status='active'").get().total;
  if (imported) console.error(`[MEMORIES] SQLite inicializado; ${imported} memória(s) legada(s) importada(s).`);
  return { imported, total, backup };
}

function migrationCompleted(name) {
  return Boolean(db().prepare("SELECT 1 FROM memory_migrations WHERE name = ?").get(name));
}

function markMigration(name, details) {
  db().prepare("INSERT OR REPLACE INTO memory_migrations (name, completed_at, details_json) VALUES (?, ?, ?)")
    .run(name, new Date().toISOString(), JSON.stringify(details || {}));
}

export async function remember(input, options = {}) {
  const memory = validateInput(input, options);
  const now = new Date().toISOString();
  const normalized = normalizeText(memory.content);
  try {
    db().prepare(`
      INSERT INTO memories (
        id, user_id, agent_id, project_id, session_id, scope, type, title, content,
        importance, source, status, created_at, updated_at, metadata_json, normalized_content
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      memory.id, memory.userId, memory.agentId, memory.projectId, memory.sessionId,
      memory.scope, memory.type, memory.title, memory.content, memory.importance,
      memory.source, memory.status, now, now, JSON.stringify(memory.metadata), normalized
    );
    // Preenche os campos novos depois do INSERT (tamanho real em bytes, datas,
    // usuário e hora). Feito em UPDATE separado para não mexer no INSERT
    // original de 16 colunas — evita erro de contagem em bancos antigos.
    const contentBytes = Buffer.byteLength(memory.content || "", "utf8");
    const contentSizeGB = Number((contentBytes / 1073741824).toFixed(9));
    const pesoGB = Number((contentSizeGB * (1 + pesoPorImportancia(memory.importance))).toFixed(9));
    db().prepare(`
      UPDATE memories SET tamanho_gb=?, peso_gb=?, data_iniciada=?, ultima_memoria=?, usuario=?, hora_execucao=?
      WHERE id=?
    `).run(
      contentSizeGB, pesoGB, now, now, memory.userId, now, memory.id
    );
  } catch (error) {
    if (/UNIQUE constraint failed/.test(error.message)) {
      const existing = db().prepare(`
        SELECT * FROM memories
        WHERE user_id = ? AND scope = ? AND IFNULL(project_id,'') = IFNULL(?,'')
          AND IFNULL(agent_id,'') = IFNULL(?,'') AND IFNULL(session_id,'') = IFNULL(?,'')
          AND normalized_content = ? AND status = 'active'
      `).get(memory.userId, memory.scope, memory.projectId, memory.agentId, memory.sessionId, normalized);
      return { ...rowToMemory(existing), deduplicated: true };
    }
    throw error;
  }
  audit(memory.id, "remember", { source: memory.source, automatic: options.automatic === true });
  return getMemory(memory.id, memory);
}

export async function createMemory(type, title, content, metadata = {}) {
  if (typeof type === "object" && type !== null) return remember(type);
  return remember({
    type, title, content,
    scope: metadata.scope || MemoryScope.USER,
    userId: metadata.userId,
    agentId: metadata.agentId,
    projectId: metadata.projectId,
    sessionId: metadata.sessionId,
    importance: metadata.importance,
    source: metadata.source,
    metadata,
  });
}

export async function getMemory(id, context = {}) {
  const memory = rowToMemory(db().prepare("SELECT * FROM memories WHERE id = ? AND status = 'active'").get(id));
  return memory && matchesVisibility(memory, context) ? memory : null;
}

export async function listMemories(filters = {}) {
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(filters.limit) || 100));
  const offset = Math.max(0, Number(filters.offset ?? ((Number(filters.page) || 1) - 1) * limit) || 0);
  let rows = db().prepare("SELECT * FROM memories WHERE status = 'active' ORDER BY updated_at DESC").all().map(rowToMemory);
  rows = rows.filter((memory) => matchesVisibility(memory, filters));
  if (filters.scope) rows = rows.filter((memory) => memory.scope === filters.scope);
  if (filters.type) {
    const types = Array.isArray(filters.type) ? filters.type : [filters.type];
    rows = rows.filter((memory) => types.includes(memory.type));
  }
  if (filters.tags?.length) rows = rows.filter((memory) => filters.tags.some((tag) => memory.metadata.tags?.includes(tag)));
  if (filters.search) {
    const needle = normalizeText(filters.search);
    rows = rows.filter((memory) => normalizeText(`${memory.title} ${memory.content}`).includes(needle));
  }
  if (filters.startDate) rows = rows.filter((memory) => memory.createdAt >= new Date(filters.startDate).toISOString());
  if (filters.endDate) rows = rows.filter((memory) => memory.createdAt <= new Date(filters.endDate).toISOString());
  if (filters.minImportance !== undefined) rows = rows.filter((memory) => memory.importance >= Number(filters.minImportance));
  return rows.slice(offset, offset + limit);
}

export async function updateMemory(id, updates, context = {}) {
  const current = await getMemory(id, context);
  if (!current) return null;
  const definedUpdates = Object.fromEntries(Object.entries(updates || {}).filter(([, value]) => value !== undefined));
  const merged = validateInput({
    ...current,
    ...definedUpdates,
    metadata: { ...current.metadata, ...(definedUpdates.metadata || {}) },
    id,
  });
  const now = new Date().toISOString();
  // Tamanho/peso recalculados a partir do conteúdo atual (bytes reais em UTF-8).
  const contentBytes = Buffer.byteLength(merged.content || "", "utf8");
  const contentSizeGB = Number((contentBytes / 1073741824).toFixed(9));
  const tamanhoGb = definedUpdates.tamanho_gb !== undefined ? Number(definedUpdates.tamanho_gb) : contentSizeGB;
  const pesoGb = definedUpdates.peso_gb !== undefined
    ? Number(definedUpdates.peso_gb)
    : Number((contentSizeGB * (1 + pesoPorImportancia(merged.importance))).toFixed(9));
  // data_iniciada nunca é sobrescrita: só entra se a linha antiga estiver vazia.
  const dataIniciada = current.data_iniciada || current.createdAt || now;
  const usuario = definedUpdates.usuario || current.usuario || merged.userId || "system";
  db().prepare(`
    UPDATE memories SET user_id=?, agent_id=?, project_id=?, session_id=?, scope=?, type=?,
      title=?, content=?, importance=?, source=?, updated_at=?, metadata_json=?, normalized_content=?,
      tamanho_gb=?, peso_gb=?, data_iniciada=?, ultima_memoria=?, usuario=?, hora_execucao=?
    WHERE id=?
  `).run(
    merged.userId, merged.agentId, merged.projectId, merged.sessionId,
    merged.scope, merged.type, merged.title, merged.content,
    merged.importance, merged.source, now,
    JSON.stringify(merged.metadata), normalizeText(merged.content),
    tamanhoGb, pesoGb, dataIniciada,
    now, usuario, now, id
  );
  audit(id, "update", { fields: Object.keys(definedUpdates) });
  return getMemory(id, context);
}

export async function forget(id, context = {}) {
  const current = await getMemory(id, context);
  if (!current) return false;
  const result = db().prepare("UPDATE memories SET status='deleted', updated_at=? WHERE id=?").run(new Date().toISOString(), id);
  audit(id, "forget");
  return result.changes > 0;
}

export const deleteMemory = forget;

function tokenize(query) {
  return [...new Set(normalizeText(query).split(/[^a-z0-9]+/).filter((word) => word.length > 1))].slice(0, 20);
}

export async function search(options, legacyLimit) {
  const input = typeof options === "string" ? { query: options, limit: legacyLimit } : (options || {});
  const query = String(input.query || "").trim();
  if (query.length < 2) return [];
  const terms = tokenize(query);
  const memories = await listMemories({ ...input, search: undefined, limit: MAX_PAGE_SIZE });
  const now = Date.now();
  return memories
    .map((memory) => {
      const title = normalizeText(memory.title);
      const content = normalizeText(memory.content);
      const tags = normalizeText((memory.metadata.tags || []).join(" "));
      let score = memory.importance * 4;
      let lexicalMatches = 0;
      for (const term of terms) {
        if (title.includes(term)) { score += 5; lexicalMatches++; }
        if (content.includes(term)) { score += 2; lexicalMatches++; }
        if (tags.includes(term)) { score += 3; lexicalMatches++; }
      }
      if (normalizeText(`${memory.title} ${memory.content}`).includes(normalizeText(query))) {
        score += 8;
        lexicalMatches++;
      }
      const daysOld = Math.max(0, (now - Date.parse(memory.updatedAt)) / 86_400_000);
      score += Math.max(0, 2 - daysOld / 45);
      return { memory, score, lexicalMatches };
    })
    .filter((entry) => entry.lexicalMatches > 0 && entry.score > memoryThreshold(terms))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(50, Math.max(1, Number(input.limit) || 5)))
    .map(({ memory, score }) => ({ ...memory, relevance: Number(score.toFixed(3)) }));
}

function memoryThreshold(terms) {
  return terms.length ? 2 : Number.POSITIVE_INFINITY;
}

export const searchRelevantMemories = search;

export async function context(options = {}) {
  const maxChars = Math.min(12_000, Math.max(500, Number(options.maxChars) || 4_000));
  const memories = await search({ ...options, limit: options.limit || 8 });
  const selected = [];
  let used = 0;
  for (const memory of memories) {
    const line = `- [${memory.scope}/${memory.type}] ${memory.title}: ${memory.content}`.slice(0, 1_200);
    if (selected.length && used + line.length > maxChars) break;
    selected.push(line);
    used += line.length;
  }
  if (selected.length) {
    const ids = memories.slice(0, selected.length).map((item) => item.id);
    const placeholders = ids.map(() => "?").join(",");
    db().prepare(`UPDATE memories SET last_used_at=? WHERE id IN (${placeholders})`).run(new Date().toISOString(), ...ids);
    ids.forEach((id) => audit(id, "context_use", { query: String(options.query || "").slice(0, 200) }));
  }
  return {
    text: selected.length ? `[Memória Mestre do PC]\n${selected.join("\n")}` : "",
    memories: memories.slice(0, selected.length),
    characters: used,
  };
}

export async function extractMemory({ userText, assistantText = "", ...scope } = {}) {
  const text = String(userText || "").trim();
  if (text.length < 12 || SECRET_PATTERNS.some((pattern) => pattern.test(text))) {
    return { save: false, reason: "Mensagem curta, irrelevante ou sensível." };
  }
  if (/^(oi|olá|ola|bom dia|boa tarde|boa noite|obrigad[oa]|valeu)[!. ]*$/i.test(text)) {
    return { save: false, reason: "Saudação ou agradecimento." };
  }
  let type;
  let memoryScope = scope.projectId ? MemoryScope.PROJECT : MemoryScope.USER;
  let importance = 0.7;
  if (/\b(prefiro|gosto de|sempre use|não use|nao use|minha preferência)\b/i.test(text)) {
    type = MemoryType.PREFERENCE;
    importance = 0.9;
    memoryScope = MemoryScope.USER;
  } else if (/\b(decidimos|decidi|fica definido|vamos usar|será usado|sera usado)\b/i.test(text)) {
    type = MemoryType.DECISION;
    importance = 0.9;
  } else if (/\b(tarefa|pendente|preciso fazer|não esquecer|nao esquecer|todo)\b/i.test(text)) {
    type = MemoryType.TASK;
    importance = 0.8;
  } else if (/\b(meu projeto|neste projeto|configuração|configuracao|roda em|usa o)\b/i.test(text)) {
    type = MemoryType.CONTEXT;
  } else {
    return { save: false, reason: "Nenhum fato estável, decisão, preferência ou tarefa detectada." };
  }
  const content = text.slice(0, 2_000);
  const saved = await remember({
    ...scope,
    scope: memoryScope,
    type,
    title: content.split(/[.!?\n]/)[0].slice(0, 100),
    content,
    importance,
    source: "chat-auto",
    metadata: { assistantSummary: String(assistantText || "").slice(0, 300) },
  }, { automatic: true });
  return { save: true, memory: saved, reason: "Informação estável detectada." };
}

// ── Refatoração de memórias com IA (Ollama) ────────────────────────

const REFACTOR_CLEAN_PROMPT = [
  "Você é o otimizador de memórias do assistente Mestre do PC.",
  "Reescreva cada memória abaixo em português do Brasil, clara, factual e concisa.",
  "Regras: nunca invente informações; nunca mude o sentido; remova redundâncias, digitações erradas e ruído;",
  "padronize nomes próprios e caminhos; mantenha fatos técnicos exatos (portas, versões, caminhos).",
  "Título com até 100 caracteres; conteúdo com até 2000 caracteres.",
  "Se a memória já estiver boa, devolva-a praticamente igual (apenas polida).",
  'Responda SOMENTE com JSON: {"memories":[{"id":"...","title":"...","content":"..."}]} usando exatamente os ids recebidos.',
].join("\n");

const REFACTOR_MERGE_PROMPT = [
  "Você é o consolidador de memórias do assistente Mestre do PC.",
  "Identifique memórias duplicadas, redundantes ou muito semelhantes e funda cada grupo em uma única entrada,",
  "preservando todos os fatos distintos do grupo (não descarte informação única). Escreva em português do Brasil.",
  "Memórias que tratam de assuntos diferentes devem permanecer separadas.",
  'Responda SOMENTE com JSON: {"merged":[{"id":"<id principal do grupo>","title":"...","content":"...","mergeIds":["<outros ids fundidos>"]}]}.',
  'Se nada puder ser fundido, responda {"merged":[]}.',
].join("\n");

async function callOllamaJson(model, messages) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REFACTOR_TIMEOUT_MS);
  try {
    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        format: "json",
        keep_alive: "10m",
        options: { temperature: 0.2, num_predict: 700 },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      throw new Error(`Ollama respondeu ${response.status}: ${detail}`);
    }
    const payload = await response.json();
    return String(payload?.message?.content ?? "");
  } finally {
    clearTimeout(timer);
  }
}

function parseAiJson(text) {
  const raw = String(text || "").trim();
  const candidates = [raw, raw.match(/\{[\s\S]*\}/)?.[0]].filter(Boolean);
  for (const candidate of candidates) {
    try { return JSON.parse(candidate); } catch { /* tenta o próximo */ }
  }
  return null;
}

function chunk(array, size) {
  const parts = [];
  for (let index = 0; index < array.length; index += size) parts.push(array.slice(index, index + size));
  return parts;
}

/**
 * Refatora memórias armazenadas usando um modelo local via Ollama.
 * - "clean": reescreve/normaliza cada memória individualmente;
 * - "consolidate": funde duplicatas/redundâncias em entradas únicas;
 * - "both": executa as duas etapas (limpeza primeiro, fusão depois).
 * @param {object} options
 * @param {"clean"|"consolidate"|"both"} [options.mode="both"]
 * @param {string}   [options.model]           Modelo Ollama (default MESTRE_MEMORY_MODEL || llama3.2:3b)
 * @param {boolean}  [options.dryRun=false]    Retorna propostas sem aplicar
 * @param {number}   [options.limit=100]       Máximo de memórias analisadas
 * @param {number}   [options.batchSize=8]     Memórias por chamada ao modelo
 * @param {object}   [options.userId/projectId/agentId/sessionId/scope/type/tags] Filtros de escopo
 * @returns {object} { model, mode, dryRun, scanned, cleaned, consolidated, mergedAway, changes[], errors[] }
 */
export async function refactorMemories(options = {}) {
  const mode = ["clean", "consolidate", "both"].includes(options.mode) ? options.mode : "both";
  const model = typeof options.model === "string" && options.model.trim()
    ? options.model.trim().slice(0, 120)
    : REFACTOR_MODEL;
  const dryRun = options.dryRun === true;
  const batchSize = Math.min(12, Math.max(1, Number(options.batchSize) || 8));
  const limit = Math.min(500, Math.max(1, Number(options.limit) || 100));
  const filters = {
    userId: options.userId ?? options.user_id,
    projectId: options.projectId ?? options.project_id,
    agentId: options.agentId ?? options.agent_id,
    sessionId: options.sessionId ?? options.session_id,
    scope: options.scope,
    type: options.type,
    tags: options.tags,
  };
  const now = new Date().toISOString();
  const result = {
    model,
    mode,
    dryRun,
    scanned: 0,
    cleaned: 0,
    consolidated: 0,
    mergedAway: 0,
    changes: [],
    errors: [],
  };

  const initial = await listMemories({ ...filters, limit });
  result.scanned = initial.length;
  if (!initial.length) return result;

  const refactorContext = { ...filters };

  // ── Etapa 1: limpeza individual (clean) ─────────────────────────
  if (mode === "clean" || mode === "both") {
    for (const batch of chunk(initial, batchSize)) {
      const listing = batch
        .map((m, i) => `${i + 1}. id:${m.id} | título:${JSON.stringify(m.title.slice(0, 150))} | conteúdo:${JSON.stringify(m.content.slice(0, 1_500))}`)
        .join("\n");
      let parsed;
      try {
        parsed = parseAiJson(await callOllamaJson(model, [
          { role: "system", content: REFACTOR_CLEAN_PROMPT },
          { role: "user", content: `Memórias:\n${listing}` },
        ]));
      } catch (error) {
        result.errors.push(`limpeza (lote de ${batch.length}): ${error.message}`);
        continue;
      }
      const candidates = Array.isArray(parsed?.memories) ? parsed.memories : [];
      const allowed = new Set(batch.map((m) => m.id));
      for (const candidate of candidates) {
        if (!candidate || typeof candidate.id !== "string" || !allowed.has(candidate.id)) continue;
        const title = String(candidate.title ?? "").trim();
        const content = String(candidate.content ?? "").trim();
        if (!content) continue;
        const original = batch.find((m) => m.id === candidate.id);
        if (title === original?.title && content === original?.content) continue;
        const change = {
          kind: "clean",
          id: candidate.id,
          title: title.slice(0, MAX_TITLE),
          content: content.slice(0, MAX_CONTENT),
          applied: false,
        };
        if (!dryRun) {
          try {
            const before = await getMemory(candidate.id, refactorContext);
            if (!before) continue;
            await updateMemory(candidate.id, {
              title: change.title,
              content: change.content,
              metadata: { refactoredAt: now, refactorModel: model },
            }, refactorContext);
            change.applied = true;
            result.cleaned++;
          } catch (error) {
            result.errors.push(`limpeza ${candidate.id}: ${error.message}`);
            continue;
          }
        }
        result.changes.push(change);
      }
    }
  }

  // ── Etapa 2: fusão de duplicatas (consolidate) ──────────────────
  if (mode === "consolidate" || mode === "both") {
    const current = mode === "both" ? await listMemories({ ...filters, limit }) : initial;
    for (const batch of chunk(current, batchSize)) {
      if (batch.length < 2) continue;
      const listing = batch
        .map((m, i) => `${i + 1}. id:${m.id} | ${m.scope}/${m.type} | atualizada:${m.updatedAt} | título:${JSON.stringify(m.title.slice(0, 150))} | conteúdo:${JSON.stringify(m.content.slice(0, 1_200))}`)
        .join("\n");
      let parsed;
      try {
        parsed = parseAiJson(await callOllamaJson(model, [
          { role: "system", content: REFACTOR_MERGE_PROMPT },
          { role: "user", content: `Memórias:\n${listing}` },
        ]));
      } catch (error) {
        result.errors.push(`consolidação (lote de ${batch.length}): ${error.message}`);
        continue;
      }
      const candidates = Array.isArray(parsed?.merged) ? parsed.merged : [];
      const allowed = new Set(batch.map((m) => m.id));
      const consumed = new Set();
      for (const candidate of candidates) {
        if (!candidate || typeof candidate.id !== "string" || !allowed.has(candidate.id) || consumed.has(candidate.id)) continue;
        const mergeIds = Array.isArray(candidate.mergeIds)
          ? candidate.mergeIds.map(String).filter((id) => allowed.has(id) && id !== candidate.id && !consumed.has(id))
          : [];
        if (!mergeIds.length) continue;
        const title = String(candidate.title ?? "").trim() || batch.find((m) => m.id === candidate.id)?.title || "Memória consolidada";
        const content = String(candidate.content ?? "").trim();
        if (!content) continue;
        const change = {
          kind: "merge",
          id: candidate.id,
          mergeIds,
          title: title.slice(0, MAX_TITLE),
          content: content.slice(0, MAX_CONTENT),
          applied: false,
        };
        mergeIds.forEach((id) => consumed.add(id));
        if (!dryRun) {
          try {
            const primary = await getMemory(candidate.id, refactorContext);
            if (!primary) continue;
            await updateMemory(candidate.id, {
              type: VALID_TYPES.has(candidate.type) ? candidate.type : primary.type,
              title: change.title,
              content: change.content,
              metadata: { consolidatedAt: now, refactorModel: model, mergedFrom: mergeIds },
            }, refactorContext);
            for (const id of mergeIds) await forget(id, refactorContext);
            change.applied = true;
            result.consolidated++;
            result.mergedAway += mergeIds.length;
          } catch (error) {
            result.errors.push(`consolidação ${candidate.id}: ${error.message}`);
            continue;
          }
        }
        result.changes.push(change);
      }
    }
  }

  if (result.cleaned || result.consolidated) {
    audit(null, "refactor", { model, mode, dryRun, cleaned: result.cleaned, consolidated: result.consolidated, mergedAway: result.mergedAway });
  }
  return result;
}

export function memoriesToCSV(memories) {
  const escape = (value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const headers = ["ID", "Tipo", "Escopo", "Título", "Conteúdo", "Usuário", "Projeto", "Agente", "Sessão", "Criação", "Atualização", "Fonte", "Tags", "Importância"];
  const rows = memories.map((memory) => [
    memory.id, memory.type, memory.scope, memory.title, memory.content, memory.userId,
    memory.projectId, memory.agentId, memory.sessionId, memory.createdAt, memory.updatedAt,
    memory.source, (memory.metadata.tags || []).join("; "), memory.importance,
  ].map(escape).join(","));
  return [headers.join(","), ...rows].join("\n");
}

export function memoriesToTXT(memories) {
  return memories.map((memory, index) => [
    `Memória ${index + 1}`,
    `ID: ${memory.id}`,
    `Tipo: ${memory.type}`,
    `Escopo: ${memory.scope}`,
    `Título: ${memory.title}`,
    `Conteúdo:\n${memory.content}`,
    `Criação: ${memory.createdAt}`,
    `Atualização: ${memory.updatedAt}`,
    `Fonte: ${memory.source}`,
    `Tags: ${(memory.metadata.tags || []).join(", ") || "-"}`,
    `Importância: ${memory.importance}`,
    "-".repeat(60),
  ].join("\n")).join("\n\n");
}

function escapeXML(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export function memoriesToExcelXML(memories) {
  const columns = ["ID", "Tipo", "Escopo", "Título", "Conteúdo", "Usuário", "Projeto", "Agente", "Sessão", "Criação", "Atualização", "Fonte", "Tags", "Importância"];
  const rows = memories.map((memory) => [
    memory.id, memory.type, memory.scope, memory.title, memory.content, memory.userId,
    memory.projectId, memory.agentId, memory.sessionId, memory.createdAt, memory.updatedAt,
    memory.source, (memory.metadata.tags || []).join(", "), memory.importance,
  ]);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    '<Worksheet ss:Name="Memórias"><Table>',
    `<Row>${columns.map((item) => `<Cell><Data ss:Type="String">${escapeXML(item)}</Data></Cell>`).join("")}</Row>`,
    ...rows.map((row) => `<Row>${row.map((item) => `<Cell><Data ss:Type="String">${escapeXML(item)}</Data></Cell>`).join("")}</Row>`),
    "</Table></Worksheet></Workbook>",
  ].join("\n");
}

export async function exportMemories(format = "csv", filters = {}) {
  const memories = [];
  for (let offset = 0; ; offset += MAX_PAGE_SIZE) {
    const page = await listMemories({ ...filters, limit: MAX_PAGE_SIZE, offset });
    memories.push(...page);
    if (page.length < MAX_PAGE_SIZE) break;
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  if (format === "json") return {
    filename: `mestre-memories-${timestamp}.json`,
    content: JSON.stringify({ memories, version: "2.0", exportedAt: new Date().toISOString() }, null, 2),
    mimeType: "application/json",
  };
  if (format === "txt") return { filename: `mestre-memories-${timestamp}.txt`, content: memoriesToTXT(memories), mimeType: "text/plain;charset=utf-8" };
  if (format === "xlsx" || format === "xml") return { filename: `mestre-memories-${timestamp}.xml`, content: memoriesToExcelXML(memories), mimeType: "application/vnd.ms-excel" };
  return { filename: `mestre-memories-${timestamp}.csv`, content: memoriesToCSV(memories), mimeType: "text/csv;charset=utf-8" };
}

function parseCSVLine(line) {
  const values = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"' && quoted && line[index + 1] === '"') { value += '"'; index++; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { values.push(value); value = ""; }
    else value += char;
  }
  values.push(value);
  return values;
}

function parseCSV(content) {
  const lines = String(content).split(/\r?\n/).filter(Boolean);
  return lines.slice(1).map(parseCSVLine).filter((row) => row[4] || row[3]).map((row) => ({
    id: row[0], type: row[1], scope: row[2], title: row[3], content: row[4],
    userId: row[5], projectId: row[6], agentId: row[7], sessionId: row[8],
    source: row[11], tags: row[12]?.split(";").map((tag) => tag.trim()).filter(Boolean),
    importance: row[13],
  }));
}

export async function importMemories(content, format = "json", defaults = {}) {
  try {
    let items;
    if (format === "json") {
      const parsed = typeof content === "string" ? JSON.parse(content) : content;
      items = Array.isArray(parsed) ? parsed : parsed.memories;
    } else if (format === "csv") {
      items = parseCSV(content);
    } else {
      return { success: false, count: 0, skipped: 0, errors: [`Formato de importação não suportado: ${format}`] };
    }
    if (!Array.isArray(items) || !items.length) return { success: false, count: 0, skipped: 0, errors: ["Nenhuma memória encontrada no arquivo."] };
    let count = 0;
    let skipped = 0;
    const errors = [];
    for (const item of items) {
      try {
        const legacyMetadata = item.metadata || {};
        const result = await remember({
          ...defaults,
          ...item,
          id: undefined,
          title: item.title || item.titulo,
          content: item.content || item.conteudo,
          scope: item.scope || legacyMetadata.scope || MemoryScope.USER,
          userId: item.userId || legacyMetadata.userId || defaults.userId,
          projectId: item.projectId || legacyMetadata.projectId || defaults.projectId,
          agentId: item.agentId || legacyMetadata.agentId || defaults.agentId,
          sessionId: item.sessionId || legacyMetadata.sessionId || defaults.sessionId,
          source: defaults.source || item.source || legacyMetadata.source || "import",
          importance: item.importance ?? legacyMetadata.importance,
          metadata: { ...legacyMetadata, importedAt: new Date().toISOString() },
        });
        if (result.deduplicated) skipped++; else count++;
      } catch (error) {
        errors.push(`${item.id || item.title || "memória"}: ${error.message}`);
      }
    }
    return { success: count > 0 || skipped > 0, count, skipped, errors };
  } catch (error) {
    return { success: false, count: 0, skipped: 0, errors: [`Erro ao processar arquivo: ${error.message}`] };
  }
}

export async function cleanupOldMemories(days = 90) {
  const cutoff = new Date(Date.now() - Math.max(1, Number(days) || 90) * 86_400_000).toISOString();
  const rows = db().prepare("SELECT id FROM memories WHERE status='active' AND created_at < ?").all(cutoff);
  for (const row of rows) await forget(row.id);
  return rows.length;
}

export function getMemoryStats(filters = {}) {
  const memories = db().prepare("SELECT * FROM memories WHERE status='active'").all().map(rowToMemory).filter((item) => matchesVisibility(item, filters));
  const totalTamanho = memories.reduce((sum, item) => sum + (Number(item.tamanho_gb) || 0), 0);
  const totalPeso = memories.reduce((sum, item) => sum + (Number(item.peso_gb) || 0), 0);
  const totalBytes = memories.reduce((sum, item) => sum + Buffer.byteLength(item.content || "", "utf8"), 0);
  const datasIniciadas = memories.map((item) => item.data_iniciada).filter(Boolean).sort();
  const datasUltima = memories.map((item) => item.ultima_memoria).filter(Boolean).sort();
  return {
    total: memories.length,
    byType: memories.reduce((acc, item) => ({ ...acc, [item.type]: (acc[item.type] || 0) + 1 }), {}),
    byScope: memories.reduce((acc, item) => ({ ...acc, [item.scope]: (acc[item.scope] || 0) + 1 }), {}),
    recentCount: memories.filter((item) => Date.now() - Date.parse(item.createdAt) < 30 * 86_400_000).length,
    // Contadores de tamanho/peso: soma de todos os cards
    totalTamanhoGB: Number(totalTamanho.toFixed(9)),
    totalPesoGB: Number(totalPeso.toFixed(9)),
    totalBytes,
    primeiroRegistro: datasIniciadas[0] || null,
    ultimaAtualizacao: datasUltima[datasUltima.length - 1] || null,
    usuarios: [...new Set(memories.map((item) => item.usuario).filter(Boolean))],
  };
}

export function closeMemoryDatabase() {
  if (!database) return;
  database.close();
  database = undefined;
}

await initMemories();
