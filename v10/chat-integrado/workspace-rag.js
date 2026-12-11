/**
 * RAG local das interações do workspace.
 * Usa node:sqlite e embeddings do Ollama, sem dependências externas.
 */
import db from "./db.js";

const OLLAMA_URL = process.env.OLLAMA_URL || "http://<scrubbed-url-domain>";
const EMBEDDING_MODEL = process.env.WORKSPACE_EMBEDDING_MODEL || "nomic-embed-text:latest";

db.exec(`
CREATE TABLE IF NOT EXISTS workspace_chunks (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  source_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}',
  embedding TEXT NOT NULL,
  embedding_model TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_workspace_chunks_source
  ON workspace_chunks(source_type, source_id);
`);

function cosine(a, b) {
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? dot / (Math.sqrt(aa) * Math.sqrt(bb)) : 0;
}

function chunkText(text, size = 900, overlap = 120) {
  const source = String(text || "").trim();
  const chunks = [];
  const step = Math.max(1, size - overlap);
  for (let offset = 0; offset < source.length; offset += step) {
    chunks.push(source.slice(offset, offset + size));
  }
  return chunks.filter(Boolean);
}

async function embed(input) {
  const response = await fetch(`${OLLAMA_URL}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBEDDING_MODEL, input }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    throw new Error(`Ollama embed HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  const data = await response.json();
  return data.embeddings || [];
}

export async function indexWorkspaceDocument({
  sourceType = "interaction",
  sourceId = "",
  title = "",
  content = "",
  metadata = {},
}) {
  const chunks = chunkText(content);
  if (!chunks.length) return { indexed: 0, model: EMBEDDING_MODEL };

  const vectors = await embed(chunks);
  if (vectors.length !== chunks.length) {
    throw new Error("Ollama retornou uma quantidade inesperada de embeddings.");
  }

  const save = db.prepare(`
    INSERT INTO workspace_chunks
      (id, source_type, source_id, title, content, metadata, embedding, embedding_model)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      content = excluded.content,
      metadata = excluded.metadata,
      embedding = excluded.embedding,
      embedding_model = excluded.embedding_model,
      updated_at = datetime('now')
  `);

  const transaction = db.transaction((items) => {
    for (const item of items) {
      save.run(
        item.id,
        sourceType,
        sourceId,
        title,
        item.content,
        JSON.stringify(metadata),
        JSON.stringify(item.embedding),
        EMBEDDING_MODEL,
      );
    }
  });

  const stablePrefix = `${sourceType}:${sourceId || title || "anonymous"}`;
  const items = chunks.map((chunk, index) => ({
    id: `${stablePrefix}:${index}`,
    content: chunk,
    embedding: vectors[index],
  }));
  transaction(items);
  return { indexed: items.length, model: EMBEDDING_MODEL };
}

export async function searchWorkspace(query, {
  limit = 6,
  minScore = 0.25,
  sourceType = null,
} = {}) {
  const [queryVector] = await embed([String(query || "")]);
  if (!queryVector) return [];

  const rows = sourceType
    ? db.prepare("SELECT * FROM workspace_chunks WHERE source_type = ?").all(sourceType)
    : db.prepare("SELECT * FROM workspace_chunks").all();

  return rows
    .map((row) => ({
      ...row,
      metadata: JSON.parse(row.metadata || "{}"),
      score: cosine(queryVector, JSON.parse(row.embedding)),
    }))
    .filter((row) => row.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(20, Math.max(1, Number(limit) || 6)))
    .map(({ embedding, ...row }) => row);
}

export async function buildWorkspaceContext(query, options = {}) {
  const hits = await searchWorkspace(query, options);
  return {
    hits,
    text: hits.map((hit, index) => [
      `[RAG ${index + 1} | ${hit.source_type} | ${hit.title} | score ${hit.score.toFixed(3)}]`,
      hit.content,
    ].join("\n")).join("\n\n"),
  };
}

export function getWorkspaceRagStats() {
  return db.prepare(`
    SELECT source_type, COUNT(*) AS chunks
    FROM workspace_chunks
    GROUP BY source_type
    ORDER BY chunks DESC
  `).all();
}
