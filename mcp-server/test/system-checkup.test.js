import test from "node:test";
import assert from "node:assert/strict";

import { createPsTaskQueue } from "../tools/ps-task-queue.js";
import {
  CHECKUP_MODULES,
  isSafeDnsDomain,
  isSafePingTarget,
  runSystemCheckup,
  sanitizeList,
} from "../tools/system-checkup.js";

/* ---------- allowlist de entrada (vai para PowerShell) ---------- */

test("allowlist aceita IPv4/hostname e rejeita payload de injecao", () => {
  assert.equal(isSafePingTarget("1.1.1.1"), true);
  assert.equal(isSafePingTarget("8.8.8.8"), true);
  assert.equal(isSafePingTarget("google.com"), true);
  assert.equal(isSafeDnsDomain("github.com"), true);

  for (const ruim of [
    "1.1.1.1; Remove-Item C:\\",
    "8.8.8.8' | rm",
    "google.com $(whoami)",
    "google.com`nStart-Process calc",
    "a b",
    "",
    "999.1.1.1",
    "host..com",
    "-n 1",
  ]) {
    assert.equal(isSafePingTarget(ruim), false, `deveria rejeitar: ${JSON.stringify(ruim)}`);
    assert.equal(isSafeDnsDomain(ruim), false, `deveria rejeitar dns: ${JSON.stringify(ruim)}`);
  }
});

test("sanitizeList separa aceitos de rejeitados, deduplica e respeita o limite", () => {
  const { aceitos, rejeitados } = sanitizeList(
    ["1.1.1.1", "1.1.1.1", "x'); calc; ('", "9.9.9.9"],
    isSafePingTarget,
  );
  assert.deepEqual(aceitos, ["1.1.1.1", "9.9.9.9"]);
  assert.deepEqual(rejeitados, [3], "identifica pela posicao, nao pelo conteudo");

  const muitos = Array.from({ length: 15 }, (_, i) => `10.0.0.${i + 1}`);
  const r = sanitizeList(muitos, isSafePingTarget, { max: 10 });
  assert.equal(r.aceitos.length, 10);
  assert.deepEqual(r.rejeitados, ["excedente:5"]);
});

/* ---------- fila com concorrência limitada ---------- */

test("runBatch respeita maxConcurrency, mantem a ordem e mede queuedMs", async () => {
  let ativos = 0;
  let pico = 0;
  const ordemDeInicio = [];
  const queue = createPsTaskQueue({
    maxConcurrency: 2,
    runner: async (task) => {
      ativos += 1;
      pico = Math.max(pico, ativos);
      ordemDeInicio.push(task.commandId);
      await new Promise((r) => setTimeout(r, 40));
      ativos -= 1;
      return { exitCode: 0, stdout: JSON.stringify({ id: task.commandId }), stderr: "", durationMs: 40 };
    },
  });
  const tasks = ["a", "b", "c", "d", "e"].map((id) => ({ commandId: id, script: "x", timeoutMs: 5000 }));
  const res = await queue.runBatch(tasks);

  assert.equal(pico, 2, "nunca deve passar de 2 simultaneas");
  assert.deepEqual(res.map((r) => r.id), ["a", "b", "c", "d", "e"], "resultado na ordem das tarefas");
  assert.ok(res.every((r) => r.ok));
  // A 3a tarefa só inicia depois que uma das duas primeiras termina.
  assert.ok(res[2].queuedMs >= 30, `queuedMs da 3a tarefa: ${res[2].queuedMs}`);
  assert.deepEqual(queue.getStatus(), {
    maxConcurrency: 2, running: 0, queued: 0, concluidas: 5, falhas: 0,
  });
});

test("runBatch isola falhas: runner que explode ou estoura tempo nao derruba o lote", async () => {
  const queue = createPsTaskQueue({
    maxConcurrency: 3,
    runner: async (task) => {
      if (task.commandId === "boom") throw new Error("runner explodiu");
      if (task.commandId === "slow") return { exitCode: null, timedOut: true, stdout: "", stderr: "", durationMs: 10 };
      return { exitCode: 0, stdout: "ok", stderr: "", durationMs: 5 };
    },
  });
  const res = await queue.runBatch([
    { commandId: "boom", script: "x" },
    { commandId: "slow", script: "x" },
    { commandId: "fine", script: "x" },
  ]);
  assert.equal(res[0].ok, false);
  assert.match(res[0].error, /explodiu/);
  assert.equal(res[1].ok, false);
  assert.equal(res[1].timedOut, true);
  assert.equal(res[2].ok, true);
  assert.equal(queue.getStatus().falhas, 2);
});

test("createPsTaskQueue valida configuracao e lote vazio", async () => {
  assert.throws(() => createPsTaskQueue({ maxConcurrency: 0 }), /entre 1 e 8/);
  assert.throws(() => createPsTaskQueue({ maxConcurrency: 9 }), /entre 1 e 8/);
  assert.throws(() => createPsTaskQueue({ runner: "nao-funcao" }), /runner/);
  const queue = createPsTaskQueue({ runner: async () => ({ exitCode: 0, stdout: "" }) });
  assert.deepEqual(await queue.runBatch([]), []);
});

/* ---------- orquestrador do checkup ---------- */

function fakeQueue(falhar = []) {
  return {
    getStatus: () => ({ maxConcurrency: 2, running: 0, queued: 0 }),
    async runBatch(tasks) {
      return tasks.map((task) => {
        const alvo = { gpu: "diag.gpu.vram", disk: "diag.disk.smart_space", network: "diag.net.ping_dns" };
        const deveFalhar = falhar.some((f) => alvo[f] === task.commandId);
        return deveFalhar
          ? { id: task.commandId, ok: false, exitCode: 1, timedOut: false, error: "", stdout: "", stderr: "acesso negado", durationMs: 300, queuedMs: 300 }
          : { id: task.commandId, ok: true, exitCode: 0, timedOut: false, error: "", stdout: JSON.stringify({ modulo: task.commandId }), stderr: "", durationMs: 300, queuedMs: 300 };
      });
    },
  };
}

test("checkup completo: 3 modulos, relatorio consolidado", async () => {
  const r = await runSystemCheckup({}, { queue: fakeQueue() });
  assert.equal(r.ok, true);
  assert.equal(r.command, "diag.system.checkup");
  assert.match(r.timestampUtc, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(r.summary.requested, 3);
  assert.equal(r.summary.succeeded, 3);
  assert.equal(r.summary.failed, 0);
  assert.equal(r.summary.partialFailure, false);
  assert.deepEqual(Object.keys(r.results).sort(), [...CHECKUP_MODULES].sort());
  assert.deepEqual(r.results.gpu.data, { modulo: "diag.gpu.vram" });
  assert.equal(r.results.network.commandId, "diag.net.ping_dns");
});

test("checkup seletivo: so gpu e network economizam o modulo disk", async () => {
  const r = await runSystemCheckup({ modules: ["gpu", "network"] }, { queue: fakeQueue() });
  assert.equal(r.summary.requested, 2);
  assert.deepEqual(Object.keys(r.results).sort(), ["gpu", "network"]);
  assert.equal(r.results.disk, undefined);
});

test("checkup tolera falha parcial e reporta o modulo com problema", async () => {
  const r = await runSystemCheckup({}, { queue: fakeQueue(["disk"]) });
  assert.equal(r.ok, true, "gpu/network ainda valem");
  assert.equal(r.summary.succeeded, 2);
  assert.equal(r.summary.failed, 1);
  assert.equal(r.summary.partialFailure, true);
  assert.equal(r.results.disk.ok, false);
  assert.equal(r.results.disk.stderr, "acesso negado");
});

test("checkup falha por completo quando nenhum modulo responde", async () => {
  const r = await runSystemCheckup({}, { queue: fakeQueue(["gpu", "disk", "network"]) });
  assert.equal(r.ok, false);
  assert.equal(r.summary.succeeded, 0);
  assert.equal(r.summary.partialFailure, false);
});

test("checkup descarta alvos invalidos e reporta em warnings", async () => {
  const r = await runSystemCheckup(
    { modules: ["network"], pingTargets: ["1.1.1.1", "8.8.8.8; rm -rf /"], dnsDomains: ["github.com", "x$(calc)"] },
    { queue: fakeQueue() },
  );
  assert.equal(r.results.network.ok, true);
  const warnings = r.summary.warnings.join(" | ");
  assert.match(warnings, /pingTarget #2 ignorado/);
  assert.match(warnings, /dnsDomain #2 ignorado/);
  assert.equal(warnings.includes("rm -rf"), false, "payload do atacante nao pode voltar na resposta");
  assert.equal(warnings.includes("calc"), false);
});

test("checkup rejeita modulo desconhecido e retorna erro claro", async () => {
  const r = await runSystemCheckup({ modules: ["cpu", "ram"] }, { queue: fakeQueue() });
  assert.equal(r.ok, false);
  assert.equal(r.summary.requested, 0);
  assert.match(r.error, /gpu, disk, network/);
  assert.match(r.summary.warnings.join(" "), /cpu, ram/);
});

test("saida que nao e JSON marca parseError e conta como falha", async () => {
  const queue = {
    getStatus: () => ({ maxConcurrency: 2, running: 0, queued: 0 }),
    runBatch: async (tasks) => tasks.map((t) => ({
      id: t.commandId, ok: true, exitCode: 0, timedOut: false, error: "",
      stdout: "texto solto, nao JSON", stderr: "", durationMs: 10, queuedMs: 0,
    })),
  };
  const r = await runSystemCheckup({ modules: ["gpu"] }, { queue });
  assert.equal(r.results.gpu.ok, false);
  assert.match(r.results.gpu.parseError, /JSON/);
  assert.equal(r.ok, false);
});

/* ---------- summary.failures[]: POR QUE falhou, não só QUANTOS ---------- */

test("summary.failures[] explica cada modulo com module, commandId e reason", async () => {
  const r = await runSystemCheckup({}, { queue: fakeQueue(["disk", "gpu"]) });
  assert.equal(r.summary.failed, 2);
  assert.ok(Array.isArray(r.summary.failures));
  assert.deepEqual(r.summary.failures, [
    { module: "gpu", commandId: "diag.gpu.vram", reason: "exitCode 1 - acesso negado" },
    { module: "disk", commandId: "diag.disk.smart_space", reason: "exitCode 1 - acesso negado" },
  ]);
});

test("checkup saudavel nao emite failures", async () => {
  const r = await runSystemCheckup({}, { queue: fakeQueue() });
  assert.equal(r.summary.failed, 0);
  assert.equal(r.summary.failures, undefined);
});

test("timeout gera reason proprio de timeout", async () => {
  const queue = {
    getStatus: () => ({ maxConcurrency: 2, running: 0, queued: 0 }),
    runBatch: async (tasks) => tasks.map((t) => ({
      id: t.commandId, ok: false, exitCode: null, timedOut: true, error: "",
      stdout: "", stderr: "", durationMs: 20001, queuedMs: 0,
    })),
  };
  const r = await runSystemCheckup({ modules: ["gpu"] }, { queue });
  assert.deepEqual(r.summary.failures, [
    { module: "gpu", commandId: "diag.gpu.vram", reason: "timeout: excedeu 20000 ms" },
  ]);
});

test("saida sem JSON vai para failures com reason de saida invalida", async () => {
  const queue = {
    getStatus: () => ({ maxConcurrency: 2, running: 0, queued: 0 }),
    runBatch: async (tasks) => tasks.map((t) => ({
      id: t.commandId, ok: true, exitCode: 0, timedOut: false, error: "",
      stdout: "texto solto, nao JSON", stderr: "", durationMs: 10, queuedMs: 0,
    })),
  };
  const r = await runSystemCheckup({ modules: ["disk"] }, { queue });
  assert.equal(r.summary.failures.length, 1);
  assert.equal(r.summary.failures[0].module, "disk");
  assert.equal(r.summary.failures[0].commandId, "diag.disk.smart_space");
  assert.match(r.summary.failures[0].reason, /saida invalida/);
});

/* ---------- módulo threat (MOD-VT, opt-in, remoto) ---------- */

test("threat NÃO entra no checkup padrão (é opt-in, consome cota)", async () => {
  const r = await runSystemCheckup({}, { queue: fakeQueue() });
  assert.equal(r.results.threat, undefined);
  assert.equal(r.summary.requested, 3);
});

test("threat sem paths falha o módulo mas não derruba os demais", async () => {
  const r = await runSystemCheckup({ modules: ["gpu", "threat"] }, { queue: fakeQueue() });
  assert.equal(r.results.gpu.ok, true);
  assert.equal(r.results.threat.ok, false);
  assert.match(r.results.threat.error, /paths/);
  assert.equal(r.summary.partialFailure, true);
  assert.ok(r.summary.failures.some((f) => f.module === "threat"));
});

test("threat com paths chama o runner e agrega failures por arquivo", async () => {
  const threatRunner = async () => ({
    ok: true,
    command: "vt.hash.checkup",
    summary: {
      requested: 2, succeeded: 1, failed: 1,
      failures: [{ path: "C:/x/ruim.exe", reason: "arquivo inexistente" }],
    },
    results: [],
  });
  const r = await runSystemCheckup(
    { modules: ["threat"], paths: ["C:/x/ok.exe", "C:/x/ruim.exe"] },
    { queue: fakeQueue(), threatRunner },
  );
  assert.equal(r.results.threat.ok, true);
  assert.equal(r.results.threat.commandId, "vt.hash.checkup");
  assert.equal(r.summary.requested, 1);
  assert.ok(r.summary.failures.some((f) => f.module === "threat" && /ruim.exe/.test(f.reason)));
});

test("threat que lança exceção é capturado sem derrubar o checkup", async () => {
  const threatRunner = async () => { throw new Error("vt-cli ausente"); };
  const r = await runSystemCheckup(
    { modules: ["gpu", "threat"], paths: ["C:/x/ok.exe"] },
    { queue: fakeQueue(), threatRunner },
  );
  assert.equal(r.results.gpu.ok, true);
  assert.equal(r.results.threat.ok, false);
  assert.match(r.results.threat.error, /vt-cli ausente/);
});

test("módulo desconhecido continua sendo rejeitado com threat na lista", async () => {
  const r = await runSystemCheckup({ modules: ["cpu"] }, { queue: fakeQueue() });
  assert.equal(r.ok, false);
  assert.match(r.error, /threat/);
});
