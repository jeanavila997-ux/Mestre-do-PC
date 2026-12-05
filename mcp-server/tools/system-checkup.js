/**
 * Checkup consolidado do Windows: GPU/VRAM, discos/S.M.A.R.T. e rede/DNS.
 *
 * Equivalente JS do `runSystemCheckup` — o projeto não usa TypeScript nem
 * `diagnosticsRegistry`; as tarefas são declaradas aqui e executadas pela
 * `psQueue` (concorrência 2), com tolerância a falha parcial.
 *
 * Segurança: `pingTargets` e `dnsDomains` vêm do cliente (LLM) e são
 * interpolados em PowerShell. Por isso passam por allowlist estrita
 * (IPv4/hostname RFC-1123) — nada de espaço, aspas, `;`, `$`, `|` ou backtick.
 * Entradas inválidas são descartadas e reportadas em `summary.warnings`,
 * nunca executadas.
 */
import { psQueue } from "./ps-task-queue.js";

export const CHECKUP_MODULES = Object.freeze(["gpu", "disk", "network"]);
const DEFAULT_PING_TARGETS = Object.freeze(["1.1.1.1", "8.8.8.8"]);
const DEFAULT_DNS_DOMAINS = Object.freeze(["google.com", "github.com", "ollama.com"]);
const MAX_LIST = 10;

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const HOSTNAME = /^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;

export function isSafePingTarget(value) {
  const text = String(value ?? "").trim();
  return IPV4.test(text) || HOSTNAME.test(text);
}

export function isSafeDnsDomain(value) {
  return HOSTNAME.test(String(value ?? "").trim());
}

/** Normaliza uma lista de entrada; devolve apenas o que passou na allowlist.
 *  Itens rejeitados são identificados pela POSIÇÃO, nunca pelo conteúdo: o
 *  texto inválido volta ao cliente (LLM) na resposta e seria um vetor de
 *  prompt injection se fosse ecoado cru.
 */
export function sanitizeList(list, validator, { max = MAX_LIST } = {}) {
  const aceitos = [];
  const rejeitados = [];
  const origem = Array.isArray(list) ? list : [];
  origem.slice(0, max).forEach((item, indice) => {
    const texto = String(item ?? "").trim();
    if (validator(texto)) { if (!aceitos.includes(texto)) aceitos.push(texto); }
    else rejeitados.push(indice + 1);
  });
  if (origem.length > max) rejeitados.push(`excedente:${origem.length - max}`);
  return { aceitos, rejeitados };
}

/* ---------- scripts PowerShell (somente leitura) ---------- */

function scriptGpu() {
  return [
    "$ErrorActionPreference = 'Continue'",
    "$gpus = @()",
    "try { $gpus = @(Get-CimInstance -ClassName Win32_VideoController -ErrorAction Stop | Select-Object Name, DriverVersion, VideoProcessor, Status, @{n='VramGB';e={ if ($_.AdapterRAM) { [math]::Round($_.AdapterRAM/1GB,1) } else { $null } }}) } catch { }",
    "$nvidia = $null",
    "if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {",
    "  try { $nvidia = @(& nvidia-smi --query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu --format=csv,noheader) } catch { }",
    "}",
    "[pscustomobject]@{ gpus = $gpus; nvidiaSmi = $nvidia } | ConvertTo-Json -Depth 4 -Compress",
  ].join("\n");
}

function scriptDisk() {
  return [
    "$ErrorActionPreference = 'Continue'",
    "$volumes = @()",
    "try { $volumes = @(Get-Volume -ErrorAction Stop | Where-Object { $_.DriveLetter } | Select-Object DriveLetter, FileSystemLabel, FileSystem, HealthStatus, @{n='SizeGB';e={[math]::Round($_.Size/1GB,1)}}, @{n='FreeGB';e={[math]::Round($_.SizeRemaining/1GB,1)}}) } catch { }",
    "$discos = @()",
    "try { $discos = @(Get-PhysicalDisk -ErrorAction Stop | Select-Object FriendlyName, MediaType, HealthStatus, OperationalStatus, @{n='SizeGB';e={[math]::Round($_.Size/1GB,1)}}) } catch { }",
    "$smart = $null",
    "try { $smart = @(Get-CimInstance -Namespace root/wmi -ClassName MSStorageDriver_FailurePredictStatus -ErrorAction Stop | Select-Object PredictFailure, Reason) } catch { }",
    "[pscustomobject]@{ volumes = $volumes; disks = $discos; smart = $smart } | ConvertTo-Json -Depth 5 -Compress",
  ].join("\n");
}

/** `targets` e `domains` chegam JÁ validados por sanitizeList. */
function scriptNetwork({ targets, domains, pingCount, stepTimeoutSec }) {
  const listaAlvos = targets.map((t) => `'${t}'`).join(",");
  const listaDominios = domains.map((d) => `'${d}'`).join(",");
  const timeoutMs = Math.max(1, Math.min(30, Number(stepTimeoutSec) || 4)) * 1000;
  const count = Math.max(1, Math.min(10, Number(pingCount) || 2));
  return [
    "$ErrorActionPreference = 'Continue'",
    `$targets = @(${listaAlvos})`,
    `$domains = @(${listaDominios})`,
    `$count = ${count}`,
    `$timeoutMs = ${timeoutMs}`,
    "$pings = @()",
    "$pinger = New-Object System.Net.NetworkInformation.Ping",
    "foreach ($t in $targets) {",
    "  $tempos = @()",
    "  for ($i = 0; $i -lt $count; $i++) {",
    "    try { $r = $pinger.Send($t, $timeoutMs); if ($r.Status -eq 'Success') { $tempos += $r.RoundtripTime } } catch { }",
    "  }",
    "  $media = $null",
    "  if ($tempos.Count -gt 0) { $media = [int](($tempos | Measure-Object -Average).Average) }",
    "  $pings += [pscustomobject]@{ target = $t; sent = $count; received = $tempos.Count; avgMs = $media }",
    "}",
    "$dnsList = @()",
    "foreach ($d in $domains) {",
    "  try {",
    "    $ips = @([System.Net.Dns]::GetHostAddresses($d) | ForEach-Object { $_.IPAddressToString })",
    "    $dnsList += [pscustomobject]@{ domain = $d; ok = $true; addresses = $ips }",
    "  } catch {",
    "    $dnsList += [pscustomobject]@{ domain = $d; ok = $false; error = 'resolucao falhou' }",
    "  }",
    "}",
    "[pscustomobject]@{ pings = $pings; dns = $dnsList } | ConvertTo-Json -Depth 5 -Compress",
  ].join("\n");
}

function parseJsonOutput(resultado) {
  const texto = String(resultado.stdout || "").trim();
  if (!texto) return { data: null, parseError: resultado.ok ? "saida vazia" : "" };
  try {
    return { data: JSON.parse(texto), parseError: "" };
  } catch {
    // PowerShell pode emitir um aviso antes do JSON; tenta a última linha.
    const ultima = texto.split(/\r?\n/).filter((l) => l.trim().startsWith("{")).pop();
    if (ultima) {
      try { return { data: JSON.parse(ultima), parseError: "" }; } catch { /* cai no erro abaixo */ }
    }
    return { data: null, parseError: "saida nao e JSON valido" };
  }
}

/**
 * Executa o checkup. `queue` é injetável para testes.
 * @returns relatório consolidado (mesmo formato do design).
 */
export async function runSystemCheckup(input = {}, { queue = psQueue } = {}) {
  const inicio = Date.now();
  const warnings = [];

  const modulosSolicitados = Array.isArray(input.modules) && input.modules.length > 0
    ? [...new Set(input.modules)]
    : [...CHECKUP_MODULES];
  const modulos = modulosSolicitados.filter((m) => CHECKUP_MODULES.includes(m));
  if (modulos.length !== modulosSolicitados.length) {
    warnings.push(`modulo(s) ignorado(s): ${modulosSolicitados.filter((m) => !CHECKUP_MODULES.includes(m)).join(", ")}`);
  }
  if (modulos.length === 0) {
    return {
      ok: false,
      command: "diag.system.checkup",
      timestampUtc: new Date().toISOString(),
      totalWallTimeMs: Date.now() - inicio,
      summary: { requested: 0, succeeded: 0, failed: 0, partialFailure: false, queueConfig: queue.getStatus(), warnings },
      results: {},
      error: "Nenhum módulo válido informado. Use: gpu, disk, network.",
    };
  }

  const tarefas = [];
  for (const mod of modulos) {
    if (mod === "gpu") {
      tarefas.push({ module: "gpu", task: { commandId: "diag.gpu.vram", script: scriptGpu(), timeoutMs: 20000 } });
    } else if (mod === "disk") {
      tarefas.push({ module: "disk", task: { commandId: "diag.disk.smart_space", script: scriptDisk(), timeoutMs: 25000 } });
    } else {
      const alvos = sanitizeList(input.pingTargets, isSafePingTarget);
      const dominios = sanitizeList(input.dnsDomains, isSafeDnsDomain);
      warnings.push(...alvos.rejeitados.map((v) => typeof v === "number"
        ? `pingTarget #${v} ignorado (invalido)`
        : `pingTargets: ${v} ignorado(s)`));
      warnings.push(...dominios.rejeitados.map((v) => typeof v === "number"
        ? `dnsDomain #${v} ignorado (invalido)`
        : `dnsDomains: ${v} ignorado(s)`));
      const targets = alvos.aceitos.length ? alvos.aceitos : [...DEFAULT_PING_TARGETS];
      const domains = dominios.aceitos.length ? dominios.aceitos : [...DEFAULT_DNS_DOMAINS];
      tarefas.push({
        module: "network",
        task: {
          commandId: "diag.net.ping_dns",
          script: scriptNetwork({
            targets,
            domains,
            pingCount: input.pingCount,
            stepTimeoutSec: input.stepTimeoutSec,
          }),
          timeoutMs: 45000,
        },
      });
    }
  }

  const lote = await queue.runBatch(tarefas.map((t) => t.task));

  const results = {};
  let succeeded = 0;
  let failed = 0;
  const failures = [];
  tarefas.forEach((entrada, i) => {
    const bruto = lote[i] || { ok: false, error: "sem resultado" };
    const { data, parseError } = parseJsonOutput(bruto);
    const ok = bruto.ok && !parseError;
    if (ok) succeeded += 1; else failed += 1;
    // summary.failures[]: explica POR QUE cada módulo falhou (o summary.failed
    // tradicional só diz QUANTOS). Motivos podem conter conteúdo de runtime,
    // então seguem truncados e nunca interpolados em comando.
    if (!ok) {
      const motivo = bruto.error
        || (bruto.timedOut ? `timeout: excedeu ${entrada.task.timeoutMs ?? 15000} ms` : "")
        || (parseError ? `saida invalida: ${parseError}` : "")
        || `exitCode ${bruto.exitCode ?? "?"}${bruto.stderr ? ` - ${String(bruto.stderr).slice(0, 200)}` : ""}`;
      failures.push({ module: entrada.module, commandId: entrada.task.commandId, reason: motivo });
    }
    results[entrada.module] = {
      ok,
      commandId: entrada.task.commandId,
      exitCode: bruto.exitCode ?? null,
      timedOut: !!bruto.timedOut,
      durationMs: bruto.durationMs ?? 0,
      queuedMs: bruto.queuedMs ?? 0,
      data,
      ...(parseError ? { parseError } : {}),
      ...(bruto.error ? { error: bruto.error } : {}),
      ...(bruto.stderr ? { stderr: String(bruto.stderr).slice(0, 800) } : {}),
      ...(bruto.truncated ? { truncated: true } : {}),
    };
  });

  return {
    ok: succeeded > 0,
    command: "diag.system.checkup",
    timestampUtc: new Date().toISOString(),
    totalWallTimeMs: Date.now() - inicio,
    summary: {
      requested: tarefas.length,
      succeeded,
      failed,
      partialFailure: succeeded > 0 && failed > 0,
      queueConfig: queue.getStatus(),
      ...(failures.length ? { failures } : {}),
      ...(warnings.length ? { warnings } : {}),
    },
    results,
  };
}
