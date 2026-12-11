#!/usr/bin/env node

/**
 * operation-usage.js — Contagem de uso real das operações da whitelist.
 *
 * Registra cada execução aceita via /run (e equivalentes internos) por id de
 * operação, persistindo em logs/config/operation-usage.json (gitignored).
 * Serve para ordenar as categorias do menu por uso real, com desempate
 * lexicográfico pt-BR e "Outros" sempre por último.
 */

import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const USAGE_FILE = join(__dirname, "..", "logs", "config", "operation-usage.json");
const MAX_ID_LENGTH = 64;
const SAVE_DEBOUNCE_MS = 2000;

const counts = new Map();
let loaded = false;
let saveTimer = null;

export function loadUsageCounts() {
  if (loaded) return counts;
  loaded = true;
  try {
    const raw = JSON.parse(readFileSync(USAGE_FILE, "utf8"));
    const usage = raw.usage || {};
    for (const [id, count] of Object.entries(usage)) {
      if (typeof count === "number" && count > 0 && typeof id === "string" && id.length <= MAX_ID_LENGTH) {
        counts.set(id, count);
      }
    }
  } catch {
    // Arquivo ausente/corrompido: começa do zero.
  }
  return counts;
}

/** Incrementa o contador de uma operação executada. Falhas de id são ignoradas. */
export function recordOperationRun(operationId) {
  loadUsageCounts();
  if (typeof operationId !== "string" || !operationId || operationId.length > MAX_ID_LENGTH) return;
  counts.set(operationId, (counts.get(operationId) || 0) + 1);
  scheduleSave();
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveUsageCounts();
  }, SAVE_DEBOUNCE_MS);
  if (saveTimer.unref) saveTimer.unref();
}

function saveUsageCounts() {
  try {
    mkdirSync(dirname(USAGE_FILE), { recursive: true });
    const usage = Object.fromEntries([...counts.entries()].sort());
    const payload = JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
      usage,
    }, null, 2) + "\n";
    const tempFile = USAGE_FILE + ".tmp";
    writeFileSync(tempFile, payload, "utf8");
    renameSync(tempFile, USAGE_FILE);
  } catch {
    // Falha ao persistir não pode derrubar o launcher: contadores ficam em memória.
  }
}

/** Encerra o timer pendente gravando imediatamente (uso em testes/harness). */
export function flushUsageCounts() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (loaded) saveUsageCounts();
}

/**
 * Reordena os nomes de categoria por soma de uso das operações de cada uma.
 * Desempate: localeCompare pt-BR. "Outros" (e sem categoria) vai para o fim.
 */
export function rankCategoryNames(names, entries) {
  loadUsageCounts();
  const score = new Map();
  for (const e of entries) {
    if (!e || !e.category) continue;
    score.set(e.category, (score.get(e.category) || 0) + (counts.get(e.id) || 0));
  }
  const rank = [...new Set(names)]
    .sort((a, b) => (score.get(b) || 0) - (score.get(a) || 0) || a.localeCompare(b, "pt-BR"));
  const out = [];
  let outros = null;
  for (const name of rank) {
    if (name.toLowerCase() === "outros" || name.trim() === "") outros = name;
    else out.push(name);
  }
  if (outros !== null) out.push(outros);
  return out;
}
