import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";

test("Memory Manager migra JSON, isola escopos e mantém CRUD/backup", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "mestre-memory-manager-"));
  t.after(async () => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, "chat-memories.json"), JSON.stringify({
    memories: [{
      id: "legacy",
      type: "note",
      title: "Legada",
      content: "Conteúdo importado",
      metadata: { importance: 5, source: "legacy", tags: ["antiga"] },
    }],
  }), "utf8");
  const legacyChatPath = join(directory, "mestre-chat.db");
  const legacyChat = new DatabaseSync(legacyChatPath);
  legacyChat.exec("CREATE TABLE memorias (id TEXT, titulo TEXT, conteudo TEXT, ativa INTEGER, criada_em TEXT, atualizada_em TEXT)");
  legacyChat.prepare("INSERT INTO memorias VALUES (?, ?, ?, ?, ?, ?)").run(
    "chat-1", "Memória do chat", "Contexto salvo no chat antigo.", 1,
    "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z"
  );
  legacyChat.close();

  process.env.MESTRE_MEMORIES_DIR = directory;
  process.env.MESTRE_MEMORY_DB = join(directory, "test.db");
  process.env.MESTRE_CHAT_DB = legacyChatPath;
  const memory = await import(`../../v10/memory-manager.js?test=${Date.now()}`);

  const initial = await memory.listMemories();
  assert.equal(initial.length, 2);
  assert.ok(initial.some((item) => item.content === "Conteúdo importado" && item.importance === 1));
  assert.ok(initial.some((item) => item.content === "Contexto salvo no chat antigo."));

  const userMemory = await memory.remember({
    userId: "jean",
    scope: "user",
    type: "preference",
    title: "Modelos locais",
    content: "Prefiro modelos locais via Ollama.",
    importance: 0.9,
  });
  const duplicate = await memory.remember({
    userId: "jean",
    scope: "user",
    type: "preference",
    content: "Prefiro modelos locais via Ollama.",
  });
  assert.equal(duplicate.id, userMemory.id);
  assert.equal(duplicate.deduplicated, true);

  // Campos V11: contador de tamanho/peso em GB, datas, usuário e hora
  assert.ok(userMemory.tamanho_gb > 0, "tamanho_gb deve ser maior que zero");
  assert.ok(userMemory.peso_gb >= userMemory.tamanho_gb, "peso_gb deve ser >= tamanho_gb");
  assert.ok(userMemory.data_iniciada, "data_iniciada deve estar preenchida");
  assert.ok(userMemory.hora_execucao, "hora_execucao deve estar preenchida");
  assert.equal(userMemory.usuario, "jean");

  await memory.remember({
    userId: "jean",
    scope: "project",
    projectId: "projeto-a",
    type: "decision",
    content: "Usar SQLite no projeto A.",
  });
  await memory.remember({
    userId: "jean",
    scope: "project",
    projectId: "projeto-b",
    type: "decision",
    content: "Usar PostgreSQL no projeto B.",
  });

  const projectA = await memory.search({ query: "banco projeto", userId: "jean", projectId: "projeto-a", limit: 10 });
  assert.ok(projectA.some((item) => item.content.includes("SQLite")));
  assert.ok(projectA.every((item) => item.projectId !== "projeto-b"));

  const context = await memory.context({ query: "modelos locais", userId: "jean", maxChars: 500 });
  assert.match(context.text, /Ollama/);
  assert.ok(context.characters <= 500);

  const updated = await memory.updateMemory(userMemory.id, { title: "Preferência de IA" }, { userId: "jean" });
  assert.equal(updated.title, "Preferência de IA");
  // data_iniciada é preservada no update; ultima_memoria/hora_execucao avançam
  assert.equal(updated.data_iniciada, userMemory.data_iniciada);
  assert.ok(updated.ultima_memoria >= userMemory.ultima_memoria);
  assert.equal(await memory.forget(userMemory.id, { userId: "jean" }), true);
  assert.equal(await memory.getMemory(userMemory.id, { userId: "jean" }), null);

  const exported = await memory.exportMemories("json", { userId: "jean", projectId: "projeto-a" });
  assert.equal(exported.mimeType, "application/json");
  assert.ok(JSON.parse(exported.content).memories.some((item) => item.content.includes("SQLite")));

  const backups = await readFile(join(directory, "chat-memories.json"), "utf8");
  assert.match(backups, /Conteúdo importado/);
  memory.closeMemoryDatabase();
});

test("extrator automático rejeita segredos e ignora mensagens transitórias", async () => {
  const memory = await import(`../../v10/memory-manager.js?extract=${Date.now()}`);
  const greeting = await memory.extractMemory({ userText: "Olá!" });
  assert.equal(greeting.save, false);
  const secret = await memory.extractMemory({ userText: "Minha api_key=abc123456789 e prefiro salvar isso." });
  assert.equal(secret.save, false);
  memory.closeMemoryDatabase();
});
