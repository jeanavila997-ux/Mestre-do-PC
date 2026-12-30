/**
 * Sensores de hardware do PC sem depender da API do NitroSense (que não existe).
 *
 * Fontes, em ordem de preferência:
 *   1. LibreHardwareMonitor — namespace WMI root/LibreHardwareMonitor (quando o
 *      LHM roda como administrador e publica WMI);
 *   2. OpenHardwareMonitor — root/OpenHardwareMonitor (legado);
 *   3. Zona térmica ACPI — root/wmi MSAcpi_ThermalZoneTemperature (limitada);
 *   4. Carga da CPU — Win32_Processor.LoadPercentage.
 *
 * Segurança: o script PowerShell é FIXO (nada do cliente é interpolado); o filtro
 * por tipo de sensor acontece em JS. Este módulo só LÊ sensores — nunca escreve
 * na EC, nunca altera fan curve. Controlar ventoinha exige ferramenta própria
 * (ex.: nbfc) e é outra operação, com risco de conflito com o NitroSense aberto.
 */

import { psQueue } from "./ps-task-queue.js";

export const TIPOS_SENSOR = Object.freeze([
  "Temperature",
  "Fan",
  "Load",
  "Power",
  "Clock",
  "Voltage",
  "Data",
  "SmallData",
  "Control",
  "Level",
  "Factor",
  "Throughput",
  "TimeSpan",
  "Energy",
  "Noise",
  "Humidity",
]);

// O que a tool devolve por padrão (evita despejar dezenas de sensores Clock/Data).
export const TIPOS_PADRAO = Object.freeze(["Temperature", "Fan", "Load", "Power"]);

const UNIDADES = Object.freeze({
  Temperature: "°C",
  Fan: "RPM",
  Load: "%",
  Power: "W",
  Clock: "MHz",
  Voltage: "V",
  Data: "GB",
  SmallData: "",
  Control: "%",
  Level: "%",
  Factor: "",
  Throughput: "B/s",
  TimeSpan: "s",
  Energy: "mWh",
  Noise: "dBA",
  Humidity: "%",
});

function scriptSensores() {
  // Script fixo: não recebe entrada do cliente.
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "function Coletar-WmiSensor($namespace, $origem) {",
    "  try {",
    "    $itens = @(Get-CimInstance -Namespace $namespace -ClassName Sensor -ErrorAction Stop)",
    "    foreach ($s in $itens) {",
    "      $v = $null; if ($s.Value -ne $null) { $v = [math]::Round([double]$s.Value, 1) }",
    "      [pscustomobject]@{ origem=$origem; namespace=$namespace; id=[string]$s.Identifier; nome=[string]$s.Name; tipo=[string]$s.SensorType; valor=$v; pai=[string]$s.Parent }",
    "    }",
    "  } catch { }",
    "}",
    "$lhm = @(Coletar-WmiSensor 'root/LibreHardwareMonitor' 'LibreHardwareMonitor')",
    "$ohm = @(Coletar-WmiSensor 'root/OpenHardwareMonitor' 'OpenHardwareMonitor')",
    "$acpi = @()",
    "try {",
    "  foreach ($z in @(Get-CimInstance -Namespace 'root/wmi' -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop)) {",
    "    $c = [math]::Round((([double]$z.CurrentTemperature / 10.0) - 273.15), 1)",
    "    $acpi += [pscustomobject]@{ origem='ACPI'; namespace='root/wmi'; id=[string]$z.InstanceName; nome='Zona termica ACPI'; tipo='Temperature'; valor=$c; pai=$null }",
    "  }",
    "} catch { }",
    "$cpuLoad = $null",
    "try { $cpuLoad = [math]::Round([double](Get-CimInstance Win32_Processor | Select-Object -First 1).LoadPercentage, 1) } catch { }",
    "[pscustomobject]@{ sensores=@($lhm + $ohm + $acpi); cpuLoadPercent=$cpuLoad; contagem=($lhm.Count + $ohm.Count + $acpi.Count) } | ConvertTo-Json -Depth 5 -Compress",
  ].join("\n");
}

function asArray(v) {
  if (Array.isArray(v)) return v;
  return v == null ? [] : [v];
}

function parseJsonOutput(resultado) {
  const texto = String(resultado?.stdout || "").trim();
  if (!texto) return { data: null, parseError: resultado?.error || "saida vazia" };
  try {
    return { data: JSON.parse(texto), parseError: "" };
  } catch {
    const ultima = texto.split(/\r?\n/).filter((l) => l.trim().startsWith("{") || l.trim().startsWith("[")).pop();
    if (ultima) {
      try {
        return { data: JSON.parse(ultima), parseError: "" };
      } catch {
        /* segue para erro */
      }
    }
    return { data: null, parseError: "saida nao e JSON valido" };
  }
}

/** Filtra/normaliza tipos pedidos; entradas desconhecidas são descartadas. */
export function normalizarTipos(tipos, incluirTodos = false) {
  if (incluirTodos === true) return [...TIPOS_SENSOR];
  if (!Array.isArray(tipos) || tipos.length === 0) return [...TIPOS_PADRAO];
  const permitidos = new Set(TIPOS_SENSOR.map((t) => t.toLowerCase()));
  const aceitos = [];
  for (const t of tipos) {
    const key = String(t || "").trim().toLowerCase();
    if (permitidos.has(key)) {
      const canonico = TIPOS_SENSOR.find((x) => x.toLowerCase() === key);
      if (canonico && !aceitos.includes(canonico)) aceitos.push(canonico);
    }
  }
  return aceitos.length ? aceitos : [...TIPOS_PADRAO];
}

export function normalizarSensor(bruto) {
  const tipo = String(bruto?.tipo || "").trim();
  const valorNum = typeof bruto?.valor === "number" ? bruto.valor : Number(bruto?.valor);
  return {
    id: bruto?.id || null,
    nome: String(bruto?.nome || "Sensor"),
    tipo,
    valor: Number.isFinite(valorNum) ? Math.round(valorNum * 10) / 10 : null,
    unidade: UNIDADES[tipo] || "",
    origem: bruto?.origem || null,
    pai: bruto?.pai || null,
  };
}

function agrupar(sensores) {
  const grupos = {
    temperatura: [],
    fan: [],
    carga: [],
    energia: [],
    clock: [],
    outros: [],
  };
  for (const s of sensores) {
    if (s.tipo === "Temperature") grupos.temperatura.push(s);
    else if (s.tipo === "Fan") grupos.fan.push(s);
    else if (s.tipo === "Load") grupos.carga.push(s);
    else if (s.tipo === "Power") grupos.energia.push(s);
    else if (s.tipo === "Clock") grupos.clock.push(s);
    else grupos.outros.push(s);
  }
  // Maiores primeiro onde faz sentido.
  grupos.temperatura.sort((a, b) => (b.valor ?? -999) - (a.valor ?? -999));
  grupos.fan.sort((a, b) => (b.valor ?? -1) - (a.valor ?? -1));
  return grupos;
}

/**
 * Coleta sensores. `queue` é injetável para testes.
 * @param {{tipos?:string[], incluirTodos?:boolean, queue?:object, timeoutMs?:number}} [options]
 */
export async function coletarSensores(options = {}) {
  const inicio = Date.now();
  const tiposAceitos = normalizarTipos(options.tipos, options.incluirTodos);
  const queue = options.queue || psQueue;

  const task = { commandId: "hardware.sensores.wmi", script: scriptSensores(), timeoutMs: options.timeoutMs || 25000 };
  let bruto;
  let falha = null;
  try {
    const lote = await queue.runBatch([task]);
    const res = lote[0] || {};
    const parsed = parseJsonOutput(res);
    if (!res.ok || parsed.parseError) {
      falha = res.error || parsed.parseError || `exit ${res.exitCode}`;
    }
    bruto = parsed.data;
  } catch (err) {
    falha = err?.message || String(err);
  }

  const todos = asArray(bruto?.sensores).map(normalizarSensor).filter((s) => s.valor !== null);
  const setTipos = new Set(tiposAceitos);
  const sensores = todos.filter((s) => setTipos.has(s.tipo));
  const grupos = agrupar(sensores);

  const origens = [...new Set(todos.map((s) => s.origem).filter(Boolean))];
  const motor = origens.includes("LibreHardwareMonitor")
    ? "LibreHardwareMonitor"
    : origens.includes("OpenHardwareMonitor")
      ? "OpenHardwareMonitor"
      : origens.includes("ACPI")
        ? "ACPI"
        : null;

  const tempMax = grupos.temperatura[0]?.valor ?? null;
  const fans = grupos.fan.map((f) => ({ nome: f.nome, rpm: f.valor, origem: f.origem }));
  const cpuLoad = typeof bruto?.cpuLoadPercent === "number" ? bruto.cpuLoadPercent : null;

  const avisos = [];
  const orientacao = [];
  if (falha) {
    avisos.push(`Coleta WMI/PowerShell falhou: ${String(falha).slice(0, 220)}`);
  }
  if (todos.length === 0) {
    orientacao.push("Instale e abra o LibreHardwareMonitor COMO ADMINISTRADOR e mantenha o WMI ativo: ele publica em root/LibreHardwareMonitor.");
    orientacao.push("Alternativa legada: OpenHardwareMonitor (root/OpenHardwareMonitor).");
    orientacao.push("Em muitos notebooks a zona térmica ACPI é a única fonte sem LHM, e mesmo assim pode vir vazia.");
  } else if (!origens.some((o) => /HardwareMonitor/i.test(o))) {
    orientacao.push("Apenas sensores ACPI/CPU disponíveis; para temperaturas de GPU e ventoinhas reais use o LibreHardwareMonitor como administrador.");
  }

  return {
    ok: !falha,
    command: "pc.sensores",
    timestampUtc: new Date().toISOString(),
    duracaoMs: Date.now() - inicio,
    disponivel: sensores.length > 0,
    motor,
    origens,
    tipos: tiposAceitos,
    cpuLoadPercent: cpuLoad,
    resumo: {
      temperaturaMaxC: tempMax,
      ventoinhas: fans,
      quantidade: sensores.length,
    },
    grupos,
    sensores,
    avisos,
    orientacao,
    seguranca: "Leitura somente. Não controla ventoinhas nem escreve na EC; não use ferramenta de fan control com o NitroSense ativo (conflito de curva).",
  };
}
