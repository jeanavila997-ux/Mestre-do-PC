/**
 * MOD-WIFI Camada B — inventário e status do host de laboratório.
 *
 * Esta é a fatia 🟢 (safe) da Camada B: só LÊ o cadastro e testa ALCANCE de
 * rede (TCP). Nada de SSH, nada de comando remoto, nada de monitor mode —
 * essas operações continuam bloqueadas até existir escopo/RoE aprovado.
 *
 * Por que existe: hoje não há como saber se o laboratório está de pé nem se o
 * host do JSON é alcançável. Sem isso, qualquer comando da Camada B falharia
 * de forma cega.
 *
 * Segurança:
 *  - endereço só pode ser IP privado/loopback ou hostname (sem IP público);
 *  - porta limitada a 1-65535;
 *  - timeout curto e sem repetição (não vira scanner);
 *  - nunca devolve `username`/credenciais na listagem pública.
 */
import { readFile } from "node:fs/promises";
import { connect } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(__dirname, "..", "..");

const PORTAS_PADRAO = Object.freeze({ ssh: 22, winrm: 5985, https: 443 });
const TIMEOUT_PADRAO_MS = 2500;
const MAX_TIMEOUT_MS = 8000;

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const HOSTNAME = /^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)*[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const ID_SEGURO = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

function fileHostsPadrao() {
  return process.env.MESTRE_WIFI_LAB_HOSTS
    || join(RAIZ, "wifi", "lab-hosts.json");
}

function fileEscopoPadrao() {
  return process.env.MESTRE_WIFI_SCOPE_DIR || join(RAIZ, "wifi", "scope");
}

/** Sufixos de DNS interno aceitos sem confirmação explícita. */
const SUFIXOS_INTERNOS = /\.(local|lan|lab|internal|home|intranet|corp)$/i;

/**
 * Aceita IP privado/loopback, hostname de rótulo único (ex.: `kali`) ou
 * hostname com sufixo interno (.local/.lan/.lab/.internal/.home/.intranet/.corp).
 *
 * Qualquer FQDN externo (ex.: `evil.com`) é RECUSADO por padrão — um cadastro
 * de laboratório apontando para fora da rede local não é laboratório. Caso o
 * operador realmente precise (VPN com DNS corporativo público), ele pode
 * declarar `allowPublicDns: true` no host, e a saída marca isso como aviso.
 */
export function isRedePrivada(valor, { allowPublicDns = false } = {}) {
  const host = String(valor ?? "").trim();
  if (!host) return false;

  if (IPV4.test(host)) {
    const [a, b] = host.split(".").map(Number);
    if (a === 10) return true;                        // 10.0.0.0/8
    if (a === 127) return true;                       // loopback
    if (a === 192 && b === 168) return true;          // 192.168.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true;  // 172.16.0.0/12
    if (a === 169 && b === 254) return true;          // link-local
    return false;                                     // IP público: sempre recusado
  }

  if (!HOSTNAME.test(host)) return false;
  if (!host.includes(".")) return true;               // rótulo único: rede local
  if (SUFIXOS_INTERNOS.test(host)) return true;       // sufixo interno
  return allowPublicDns === true;                     // FQDN externo: só com opt-in
}

export function normalizarPorta(valor, padrao = PORTAS_PADRAO.ssh) {
  const n = valor == null || valor === "" ? padrao : Number(valor);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`porta inválida: ${valor} (use 1-65535)`);
  }
  return n;
}

function normalizarTimeout(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) return TIMEOUT_PADRAO_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(250, Math.trunc(n)));
}

export function caminhoHosts(caminho = null) {
  return caminho ? resolve(RAIZ, caminho) : fileHostsPadrao();
}

/**
 * Lê e valida o cadastro de hosts. Nunca lança por arquivo ausente: devolve
 * `{ ok:false, reason }` para o chamador decidir (a UI mostra "não cadastrado").
 */
export async function loadLabHosts({ caminho = null } = {}) {
  const abs = caminhoHosts(caminho);
  let bruto;
  try {
    bruto = await readFile(abs, "utf8");
  } catch (err) {
    return {
      ok: false,
      file: abs,
      reason: err?.code === "ENOENT"
        ? "cadastro ausente: crie wifi/lab-hosts.json com {\"hosts\":[{id,address,...}]}"
        : `falha ao ler o cadastro: ${err?.code || err?.message}`,
      hosts: [],
    };
  }
  let dados;
  try {
    dados = JSON.parse(bruto);
  } catch {
    return { ok: false, file: abs, reason: "cadastro não é JSON válido", hosts: [] };
  }
  const lista = Array.isArray(dados?.hosts) ? dados.hosts : null;
  if (!lista) {
    return { ok: false, file: abs, reason: "cadastro inválido: falta o array 'hosts'", hosts: [] };
  }

  const hosts = [];
  const invalidos = [];
  for (const [i, h] of lista.entries()) {
    if (!h || typeof h !== "object") { invalidos.push({ index: i, reason: "não é objeto" }); continue; }
    const id = String(h.id ?? "").trim();
    const address = String(h.address ?? "").trim();
    if (!ID_SEGURO.test(id)) { invalidos.push({ index: i, id, reason: "id inválido (use [a-z0-9._-], até 64)" }); continue; }
    const allowPublicDns = h.allowPublicDns === true;
    if (!isRedePrivada(address, { allowPublicDns })) {
      invalidos.push({
        index: i,
        id,
        reason: "address deve ser IP privado/loopback ou hostname interno (para FQDN externo, declare allowPublicDns:true)",
      });
      continue;
    }
    const transporte = String(h.transport ?? "ssh").toLowerCase();
    let porta;
    try {
      porta = normalizarPorta(h.port, PORTAS_PADRAO[transporte] ?? PORTAS_PADRAO.ssh);
    } catch (e) {
      invalidos.push({ index: i, id, reason: e.message });
      continue;
    }
    hosts.push({
      id,
      name: typeof h.name === "string" ? h.name.slice(0, 120) : id,
      kind: typeof h.kind === "string" ? h.kind.slice(0, 40) : "linux",
      enabled: h.enabled !== false,
      address,
      transport: transporte,
      port: porta,
      // username NÃO entra na saída pública; guardado só para uso futuro (SSH).
      _username: typeof h.username === "string" ? h.username : null,
      // true quando o endereço não é rede privada e o operador optou por permitir.
      publicDns: allowPublicDns && !isRedePrivada(address),
      notes: typeof h.notes === "string" ? h.notes.slice(0, 300) : null,
    });
  }

  return {
    ok: true,
    file: abs,
    updatedAt: typeof dados.updatedAt === "string" ? dados.updatedAt : null,
    hosts,
    count: hosts.length,
    ...(invalidos.length ? { invalid: invalidos } : {}),
  };
}

/** Versão pública de um host (sem credenciais). */
function hostPublico(h) {
  const { _username, ...resto } = h;
  return { ...resto, hasUsername: Boolean(_username) };
}

/** Teste de alcance TCP puro (sem SSH, sem banner, sem comando). */
export function probeTcp({ host, port, timeoutMs = TIMEOUT_PADRAO_MS } = {}) {
  const inicio = Date.now();
  return new Promise((resolveProbe) => {
    let finalizado = false;
    const socket = connect({ host, port });

    const terminar = (resultado) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch { /* já fechado */ }
      resolveProbe({ ...resultado, latencyMs: Date.now() - inicio });
    };

    const timer = setTimeout(
      () => terminar({ reachable: false, reason: `timeout (${timeoutMs} ms)` }),
      timeoutMs,
    );
    if (typeof timer.unref === "function") timer.unref();

    socket.once("connect", () => terminar({ reachable: true, reason: null }));
    socket.once("error", (err) => {
      const motivo = err?.code === "ECONNREFUSED" ? "porta fechada (host de pé, serviço não)"
        : err?.code === "EHOSTUNREACH" || err?.code === "ENETUNREACH" ? "host inalcançável"
        : err?.code === "ENOTFOUND" ? "nome não resolve"
        : err?.code === "ETIMEDOUT" ? "timeout de conexão"
        : (err?.code || err?.message || "erro desconhecido");
      terminar({ reachable: false, reason: motivo });
    });
  });
}

/**
 * wifi.labhost.list — lista os hosts cadastrados (sem credenciais, sem rede).
 */
export async function listLabHosts({ caminho = null } = {}) {
  const carregado = await loadLabHosts({ caminho });
  const base = {
    ok: carregado.ok,
    command: "wifi.labhost.list",
    file: carregado.file,
    timestampUtc: new Date().toISOString(),
  };
  if (!carregado.ok) {
    return { ...base, error: carregado.reason, hosts: [], count: 0 };
  }
  return {
    ...base,
    updatedAt: carregado.updatedAt,
    count: carregado.count,
    hosts: carregado.hosts.map(hostPublico),
    enabled: carregado.hosts.filter((h) => h.enabled).length,
    ...(carregado.invalid ? { invalid: carregado.invalid } : {}),
  };
}

/**
 * wifi.labhost.status — o host está cadastrado? está alcançável?
 *
 * `probe:false` só consulta o cadastro (offline, instantâneo).
 * `probe:true` faz UM teste TCP (sem SSH, sem comando remoto).
 */
export async function labHostStatus({
  hostId = null,
  caminho = null,
  probe = true,
  port = null,
  timeoutMs = TIMEOUT_PADRAO_MS,
} = {}) {
  const carregado = await loadLabHosts({ caminho });
  const base = {
    command: "wifi.labhost.status",
    timestampUtc: new Date().toISOString(),
    file: carregado.file,
  };

  if (!carregado.ok) {
    return {
      ...base,
      ok: false,
      registered: false,
      reason: carregado.reason,
      hint: "a Camada B depende deste cadastro; sem ele nenhum comando de laboratório roda",
    };
  }
  if (carregado.count === 0) {
    return { ...base, ok: false, registered: false, reason: "nenhum host válido cadastrado", invalid: carregado.invalid || [] };
  }

  const id = hostId ? String(hostId).trim() : null;
  const host = id
    ? carregado.hosts.find((h) => h.id === id)
    : carregado.hosts.find((h) => h.enabled) || carregado.hosts[0];

  if (!host) {
    return {
      ...base,
      ok: false,
      registered: false,
      reason: `host '${id}' não encontrado no cadastro`,
      available: carregado.hosts.map((h) => h.id),
    };
  }

  let porta;
  try {
    porta = normalizarPorta(port, host.port);
  } catch (e) {
    return { ...base, ok: false, registered: true, host: hostPublico(host), reason: e.message };
  }

  const resultado = {
    ...base,
    ok: true,
    registered: true,
    host: hostPublico(host),
    enabled: host.enabled,
    port: porta,
    probed: false,
  };

  if (!host.enabled) {
    return { ...resultado, reachable: null, reason: "host está desabilitado no cadastro (enabled:false)" };
  }
  if (probe === false) {
    return { ...resultado, reachable: null, reason: null };
  }

  const alcance = await probeTcp({
    host: host.address,
    port: porta,
    timeoutMs: normalizarTimeout(timeoutMs),
  });
  return {
    ...resultado,
    probed: true,
    reachable: alcance.reachable,
    latencyMs: alcance.latencyMs,
    reason: alcance.reason,
    // Dica honesta: alcance TCP não significa que a Camada B está liberada.
    nextStep: alcance.reachable
      ? "alcance OK — mas monitor mode/recon continuam bloqueados até existir escopo/RoE aprovado (scope_validate)"
      : "verifique cabo/rede/IP do adaptador e se o sshd está ativo no host",
  };
}

/** Diretório de escopos (usado pelos gates da Camada B). */
export function dirEscopos() {
  return fileEscopoPadrao();
}

/** Lista os escopos .json disponíveis (nomes apenas, sem ler conteúdo). */
export async function listScopeFiles() {
  const { readdir } = await import("node:fs/promises");
  const dir = dirEscopos();
  try {
    const nomes = await readdir(dir);
    return nomes
      .filter((n) => n.toLowerCase().endsWith(".json"))
      .sort()
      .map((n) => ({ name: n, path: `wifi/scope/${n}` }));
  } catch {
    return [];
  }
}
