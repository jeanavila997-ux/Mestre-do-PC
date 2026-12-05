/**
 * Fila de tarefas PowerShell com concorrência limitada.
 *
 * Equivalente JS do `psTaskQueue` (o projeto não usa TypeScript): executa um lote
 * de scripts somente-leitura, no máximo N em paralelo, medindo quanto tempo cada
 * tarefa esperou na fila e quanto durou — sem derrubar o lote inteiro quando uma
 * tarefa falha ou estoura o tempo.
 *
 * Segurança: o runner padrão só aceita um corpo de script já montado pelo
 * chamador (nunca comando livre de origem externa), roda com
 * `-NoProfile -NonInteractive`, limita o tamanho da saída e mata o processo no
 * timeout.
 */
import { spawn } from "node:child_process";

export const OUTPUT_LIMIT_BYTES = 512 * 1024;

/** Runner padrão: executa o script no powershell.exe e captura a saída. */
export function runPowerShellTask(task, { timeoutMs }) {
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = "";
    let stderr = "";
    let truncated = false;
    let finalizado = false;

    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", task.script],
      { windowsHide: true },
    );

    const encerrar = (resultado) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      resolve({ ...resultado, stdout, stderr, truncated, durationMs: Date.now() - started });
    };

    const timer = setTimeout(() => {
      try { child.kill("SIGKILL"); } catch { /* processo já saiu */ }
      encerrar({ exitCode: null, timedOut: true });
    }, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();

    child.stdout?.on("data", (chunk) => {
      if (stdout.length >= OUTPUT_LIMIT_BYTES) { truncated = true; return; }
      stdout += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk) => {
      if (stderr.length >= 64 * 1024) return;
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => encerrar({ exitCode: null, timedOut: false, error: err.message }));
    child.on("close", (code) => encerrar({ exitCode: code, timedOut: false }));
  });
}

/**
 * Cria uma fila reutilizável. `runner` é injetável para testes.
 * `getStatus()` devolve a configuração + carga atual (equivalente ao design).
 */
export function createPsTaskQueue({ maxConcurrency = 2, runner = runPowerShellTask } = {}) {
  if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1 || maxConcurrency > 8) {
    throw new Error("maxConcurrency deve ser um inteiro entre 1 e 8.");
  }
  if (typeof runner !== "function") throw new Error("runner deve ser uma função.");

  const estado = { maxConcurrency, running: 0, queued: 0, concluidas: 0, falhas: 0 };

  async function executar(task, inicioLote) {
    estado.running += 1;
    const queuedMs = Date.now() - inicioLote;
    let saida;
    try {
      saida = await runner(task, { timeoutMs: task.timeoutMs || 15000 });
    } catch (err) {
      saida = { exitCode: null, timedOut: false, error: err?.message || String(err), stdout: "", stderr: "" };
    } finally {
      estado.running -= 1;
      estado.concluidas += 1;
    }
    const ok = !saida.timedOut && !saida.error && saida.exitCode === 0;
    if (!ok) estado.falhas += 1;
    return {
      id: task.id || task.commandId || `task-${estado.concluidas}`,
      ok,
      exitCode: saida.exitCode ?? null,
      timedOut: !!saida.timedOut,
      error: saida.error || "",
      stdout: String(saida.stdout || ""),
      stderr: String(saida.stderr || ""),
      truncated: !!saida.truncated,
      queuedMs,
      durationMs: Number.isFinite(saida.durationMs) ? saida.durationMs : 0,
    };
  }

  /** Roda o lote inteiro; devolve os resultados na MESMA ordem das tarefas. */
  async function runBatch(tasks = []) {
    if (!Array.isArray(tasks) || tasks.length === 0) return [];
    const inicioLote = Date.now();
    const resultados = new Array(tasks.length);
    let proximo = 0;

    const trabalhador = async () => {
      for (;;) {
        const indice = proximo;
        proximo += 1;
        if (indice >= tasks.length) return;
        estado.queued = Math.max(0, tasks.length - indice - estado.running);
        resultados[indice] = await executar(tasks[indice], inicioLote);
      }
    };

    estado.queued = Math.max(0, tasks.length - maxConcurrency);
    const trabalhadores = Array.from({ length: Math.min(maxConcurrency, tasks.length) }, trabalhador);
    await Promise.all(trabalhadores);
    estado.queued = 0;
    return resultados;
  }

  function getStatus() {
    return {
      maxConcurrency: estado.maxConcurrency,
      running: estado.running,
      queued: estado.queued,
      concluidas: estado.concluidas,
      falhas: estado.falhas,
    };
  }

  return { runBatch, getStatus };
}

/** Fila padrão do processo (concorrência 2, como no design). */
export const psQueue = createPsTaskQueue({ maxConcurrency: 2 });
