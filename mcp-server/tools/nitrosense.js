/**
 * Integração Acer NitroSense — AUMID + licença OEM CLiP.
 *
 * Escopo de orquestrador (não é crack e não controla hardware):
 *   - detecta o pacote Appx e o processo do NitroSense (PowerShell somente-leitura);
 *   - lê/diagnostica as licenças CLiP em ClipSVC\Archive\Apps (fs puro);
 *   - faz backup dos XMLs com manifesto SHA-256;
 *   - PREPARA (não executa) a restauração: valida o XML e gera um script
 *     elevado revisável que deposita o arquivo em ClipSVC\Install\Migration
 *     e, só com -ExecutarClipUp, roda ClipUp.exe -p -s -o (mesma linha da
 *     tarefa agendada do Windows "License Validation").
 *
 * O app NitroSense não expõe API de temperatura/fan; isso fica em pc-sensores.js
 * (LibreHardwareMonitor/ACPI). Este módulo não escreve na EC e não altera licença.
 *
 * Arquitetura (ver AGENTS.md): helper ESM de mcp-server/tools. As consultas
 * PowerShell são scripts FIXOS, sem interpolação de entrada do usuário, e passam
 * pela psQueue (mesmo padrão de system-checkup.js). A ação de ABRIR o app não
 * está aqui: ela é a operação de whitelist `nitrosense_abrir` no launcher.
 */

import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, dirname, basename, extname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { psQueue } from "./ps-task-queue.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MCP_DIR = resolve(__dirname, "..");
const PROJECT_ROOT = resolve(MCP_DIR, "..");

// ==== Identidade do app (confirmada na máquina: Get-AppxPackage + manifesto) ====
export const NITROSENSE = Object.freeze({
  displayName: "Acer NitroSense",
  // O AUMID é estável entre updates de versão (não carrega a versão no nome).
  aumid: "AcerIncorporated.NitroSenseV31_48frkmn4z8aw4!App",
  packageFamilyName: "AcerIncorporated.NitroSenseV31_48frkmn4z8aw4",
  packageNamePrefix: "AcerIncorporated.NitroSense",
  publisherId: "48frkmn4z8aw4",
  pfm: "acerincorporated.nitrosensev31_48frkmn4z8aw4",
  productId: "9PB76B51CG27",
  storeUrl: "https://apps.microsoft.com/detail/9PB76B51CG27",
});

const PROGRAM_DATA = process.env.ProgramData || "C:\\ProgramData";

export const CLIPSVC_PATHS = Object.freeze({
  root: join(PROGRAM_DATA, "Microsoft", "Windows", "ClipSVC"),
  archiveApps: join(PROGRAM_DATA, "Microsoft", "Windows", "ClipSVC", "Archive", "Apps"),
  migration: join(PROGRAM_DATA, "Microsoft", "Windows", "ClipSVC", "Install", "Migration"),
  clipUp: join(process.env.WINDIR || "C:\\Windows", "System32", "ClipUp.exe"),
});

const DEFAULT_BACKUP_DIR = join(MCP_DIR, "private", "nitrosense-licencas");
const DEFAULT_RESTORE_DIR = join(MCP_DIR, "private", "nitrosense-restauracao");
const CLOCK_FUTURE_LIMIT_MIN = 60;

/* ========================================================================== */
/* Utilitários XML (sem dependência externa; os XML da CLiP são simples)       */
/* ========================================================================== */

function decodeEntities(texto) {
  return String(texto)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Conteúdo do primeiro elemento com esse nome (ignora atributos na abertura). */
export function extrairTag(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decodeEntities(m[1].trim()) : null;
}

/** Atributo da tag de abertura indicada (ex.: atributo "Type" de <LicenseInfo>). */
export function extrairAtributo(xml, tag, attr) {
  const m = xml.match(new RegExp(`<${tag}\\b[^>]*?\\b${attr}="([^"]*)"`, "i"));
  return m ? decodeEntities(m[1]) : null;
}

function extrairTodasTags(xml, tag) {
  const saida = [];
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi");
  let m;
  while ((m = re.exec(xml)) !== null) saida.push(decodeEntities(m[1].trim()));
  return saida;
}

function decodificarCustomPolicies(xml) {
  const b64 = extrairTag(xml, "CustomPolicies");
  if (!b64) return null;
  try {
    return JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

function hashArquivo(arquivo) {
  try {
    return createHash("sha256").update(readFileSync(arquivo)).digest("hex");
  } catch {
    return null;
  }
}

/**
 * Converte um XML de licença CLiP em objeto plano. Nunca inclui o XML bruto
 * (ele carrega bloco de assinatura e hash de hardware).
 */
export function analisarLicencaXml(arquivo, conteudo) {
  const xml = String(conteudo || "");
  const custom = decodificarCustomPolicies(xml);
  const associatedPfns = extrairTodasTags(xml, "AssociatedPFNs")
    .flatMap((v) => v.split(/\s+/))
    .map((v) => v.trim())
    .filter(Boolean);

  return {
    arquivo,
    nomeArquivo: basename(String(arquivo || "")),
    licenseId: extrairAtributo(xml, "License", "LicenseID"),
    rootId: extrairAtributo(xml, "License", "ID"),
    contentId: extrairAtributo(xml, "License", "ContentID"),
    licenseVersion: extrairAtributo(xml, "License", "Version"),
    bindingType: extrairAtributo(xml, "Binding", "Binding_Type"),
    productId: extrairTag(xml, "ProductID")
      || custom?.productId
      || (Array.isArray(custom?.packages) ? custom.packages[0]?.productId : null)
      || null,
    pfm: extrairTag(xml, "PFM"),
    associatedPfns,
    licenseType: extrairAtributo(xml, "LicenseInfo", "Type"),
    licenseUsage: extrairAtributo(xml, "LicenseInfo", "LicenseUsage"),
    licenseCategory: extrairAtributo(xml, "LicenseInfo", "LicenseCategory"),
    leaseRequired: extrairTag(xml, "LeaseRequired"),
    leaseRenewalPeriod: extrairTag(xml, "LeaseRenewalPeriod"),
    issuedDate: extrairTag(xml, "IssuedDate"),
    beginDate: extrairTag(xml, "BeginDate"),
    lastUpdateDate: extrairTag(xml, "LastUpdateDate"),
    policyAt: custom?.policyAt || null,
    customProductId: custom?.productId || null,
    temSplicense: /<SPLicenseBlock\b/i.test(xml),
    temAssinatura: /<Signature\b/i.test(xml),
    bytes: Buffer.byteLength(xml, "utf8"),
    sha256: hashArquivo(arquivo)
      || createHash("sha256").update(xml, "utf8").digest("hex"),
  };
}

/**
 * Classifica a licença: NitroSense, app irmão Acer (mesmo publisher hash) ou
 * outra coisa. O match NÃO pode ser só pelo publisherId: Purified Voice e
 * outros apps Acer compartilham `48frkmn4z8aw4`.
 */
export function classificarLicenca(info) {
  const pfm = String(info.pfm || "").toLowerCase();
  const pfns = (info.associatedPfns || []).map((p) => String(p).toLowerCase());
  const productId = String(info.productId || "").toUpperCase();

  if (pfm === NITROSENSE.pfm) return { nitro: true, motivo: "pfm" };
  if (pfns.includes(NITROSENSE.packageFamilyName.toLowerCase())) {
    return { nitro: true, motivo: "associatedPfn" };
  }
  if (productId === NITROSENSE.productId) return { nitro: true, motivo: "productId" };

  const eAcer = pfm.startsWith("acerincorporated.")
    || pfns.some((p) => p.startsWith("acerincorporated."));
  if (eAcer) return { nitro: false, motivo: "app-irmao-acer" };
  return { nitro: false, motivo: "outro" };
}

/* ========================================================================== */
/* Varredura do ClipSVC                                                        */
/* ========================================================================== */

export function listarXmlRecursivo(dir) {
  if (!existsSync(dir)) return [];
  const saida = [];
  const pilha = [dir];
  while (pilha.length) {
    const atual = pilha.pop();
    let itens;
    try {
      itens = readdirSync(atual, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const it of itens) {
      const p = join(atual, it.name);
      if (it.isDirectory()) pilha.push(p);
      else if (it.isFile() && /\.xml$/i.test(it.name)) saida.push(p);
    }
  }
  return saida;
}

/**
 * Varre o Archive\Apps e devolve os XMLs de apps Acer já parseados, com a
 * classificação embutida. Arquivos ilegíveis são contados, nunca derrubam.
 */
export function listarLicencas(archiveDir = CLIPSVC_PATHS.archiveApps) {
  const arquivos = listarXmlRecursivo(archiveDir);
  const licencas = [];
  let leiturasFalhas = 0;

  for (const arq of arquivos) {
    let xml;
    try {
      xml = readFileSync(arq, "utf8");
    } catch {
      leiturasFalhas += 1;
      continue;
    }
    const lower = xml.toLowerCase();
    // Pré-filtro barato: só parseia o que menciona a família Acer/NitroSense.
    if (
      !lower.includes("acerincorporated")
      && !lower.includes(NITROSENSE.publisherId)
      && !lower.includes(NITROSENSE.productId.toLowerCase())
    ) {
      continue;
    }
    try {
      const info = analisarLicencaXml(arq, xml);
      const cls = classificarLicenca(info);
      info.nitro = cls.nitro;
      info.matchMotivo = cls.motivo;
      licencas.push(info);
    } catch {
      leiturasFalhas += 1;
    }
  }

  return { archiveDir, totalXml: arquivos.length, leiturasFalhas, licencas };
}

/* ========================================================================== */
/* PowerShell somente-leitura (scripts fixos; sem input interpolado)           */
/* ========================================================================== */

function scriptApp() {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$pkgs = foreach ($p in @(Get-AppxPackage -Name '*NitroSense*')) {",
    "  $ids = @()",
    "  try { $m = Get-AppxPackageManifest -Package $p -ErrorAction Stop; $ids = @($m.Package.Applications.Application | ForEach-Object { [string]$_.Id }) } catch { }",
    "  [pscustomobject]@{ name=$p.Name; packageFullName=$p.PackageFullName; packageFamilyName=$p.PackageFamilyName; version=[string]$p.Version; installLocation=$p.InstallLocation; status=[string]$p.Status; appIds=$ids }",
    "}",
    "$procs = @(Get-Process -Name 'NitroSense' -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ id=$_.Id; processName=$_.ProcessName } })",
    "[pscustomobject]@{ packages=@($pkgs); processes=$procs } | ConvertTo-Json -Depth 5 -Compress",
  ].join("\n");
}

function scriptClipSvc() {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$s = Get-Service -Name ClipSVC",
    "$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)",
    "[pscustomobject]@{ name=[string]$s.Name; status=[string]$s.Status; startType=[string]$s.StartType; isAdmin=[bool]$admin } | ConvertTo-Json -Compress",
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
        /* cai no erro abaixo */
      }
    }
    return { data: null, parseError: "saida nao e JSON valido" };
  }
}

async function consultarSistema({ queue = psQueue } = {}) {
  const tarefas = [
    { commandId: "nitrosense.app", script: scriptApp(), timeoutMs: 20000 },
    { commandId: "nitrosense.clipsvc", script: scriptClipSvc(), timeoutMs: 15000 },
  ];
  const lote = await queue.runBatch(tarefas);
  const appRes = lote[0] || {};
  const svcRes = lote[1] || {};
  const appParsed = parseJsonOutput(appRes);
  const svcParsed = parseJsonOutput(svcRes);
  return {
    app: appParsed.data,
    clipSvc: svcParsed.data,
    falhas: [
      ...(!appRes.ok || appParsed.parseError ? [{ alvo: "app", motivo: appRes.error || appParsed.parseError || `exit ${appRes.exitCode}` }] : []),
      ...(!svcRes.ok || svcParsed.parseError ? [{ alvo: "clipSvc", motivo: svcRes.error || svcParsed.parseError || `exit ${svcRes.exitCode}` }] : []),
    ],
  };
}

/* ========================================================================== */
/* Relógio                                                                     */
/* ========================================================================== */

/** Desvio em minutos entre agora e a licença mais recente; negativo = futuro. */
export function avaliarRelogio(licencas, agora = new Date()) {
  const tempos = (licencas || [])
    .map((l) => Date.parse(l.issuedDate || ""))
    .filter((n) => Number.isFinite(n));
  if (tempos.length === 0) {
    return { maisRecente: null, desvioMin: null, futuro: false };
  }
  const maisRecenteMs = Math.max(...tempos);
  const desvioMin = Math.round((agora.getTime() - maisRecenteMs) / 60000);
  return {
    maisRecente: new Date(maisRecenteMs).toISOString(),
    desvioMin,
    futuro: desvioMin < -CLOCK_FUTURE_LIMIT_MIN,
  };
}

/* ========================================================================== */
/* Diagnóstico completo                                                        */
/* ========================================================================== */

function resumoLicenca(l) {
  return {
    arquivo: l.nomeArquivo,
    licenseId: l.licenseId,
    contentId: l.contentId,
    productId: l.productId,
    pfm: l.pfm,
    associatedPfns: l.associatedPfns,
    bindingType: l.bindingType,
    licenseType: l.licenseType,
    licenseUsage: l.licenseUsage,
    licenseCategory: l.licenseCategory,
    leaseRequired: l.leaseRequired,
    issuedDate: l.issuedDate,
    beginDate: l.beginDate,
    policyAt: l.policyAt,
    temAssinatura: l.temAssinatura,
    temSplicense: l.temSplicense,
    matchMotivo: l.matchMotivo,
    sha256: l.sha256,
    bytes: l.bytes,
  };
}

export async function diagnostico(options = {}) {
  const inicio = Date.now();
  const archiveDir = options.archiveDir || CLIPSVC_PATHS.archiveApps;
  const avisos = [];
  const notas = [];

  // 1) Licenças (fs) — falha aqui não derruba o resto.
  let varredura;
  try {
    varredura = listarLicencas(archiveDir);
  } catch (err) {
    varredura = { archiveDir, totalXml: 0, leiturasFalhas: 0, licencas: [] };
    avisos.push(`Não foi possível varrer ${archiveDir}: ${err?.message || err}`);
  }
  const licencasNitro = varredura.licencas.filter((l) => l.nitro);
  const licencasRelacionadas = varredura.licencas.filter((l) => !l.nitro);

  if (!existsSync(archiveDir)) {
    notas.push(`Pasta ClipSVC\\Archive\\Apps ausente (${archiveDir}). Em máquina nova a licença costuma ser obtida no primeiro início do app com internet.`);
  } else if (licencasNitro.length === 0) {
    notas.push("Nenhuma licença CLiP do NitroSense encontrada no Archive (normal antes do primeiro início/ativação online, ou se o app nunca foi aberto).");
  }
  if (varredura.leiturasFalhas > 0) {
    avisos.push(`${varredura.leiturasFalhas} XML(s) do ClipSVC não puderam ser lidos (permissão/arquivo ocupado).`);
  }

  // 2) Pacote/serviço (PowerShell fixo).
  let sistema = { app: null, clipSvc: null, falhas: [] };
  try {
    sistema = await consultarSistema(options);
  } catch (err) {
    sistema.falhas.push({ alvo: "powershell", motivo: err?.message || String(err) });
  }
  for (const f of sistema.falhas) {
    avisos.push(`Consulta ${f.alvo} falhou: ${String(f.motivo || "").slice(0, 220)}`);
  }

  const pacotes = asArray(sistema.app?.packages).map((p) => ({
    name: p.name,
    packageFullName: p.packageFullName,
    packageFamilyName: p.packageFamilyName,
    version: p.version,
    installLocation: p.installLocation,
    status: p.status,
    appIds: asArray(p.appIds),
  }));
  const processos = asArray(sistema.app?.processes).map((p) => ({ id: p.id, processName: p.processName }));
  const pacote = pacotes[0] || null;
  const instalado = pacotes.length > 0;

  if (!instalado) {
    if (licencasNitro.length > 0) {
      avisos.push("Há licença do NitroSense no ClipSVC, mas o pacote Appx não foi retornado para este usuário (pode estar instalado para outro usuário ou removido).");
    } else {
      avisos.push(`NitroSense não instalado para este usuário. Store: ${NITROSENSE.storeUrl}`);
    }
  } else if (pacote.name && !pacote.name.toLowerCase().startsWith(NITROSENSE.packageNamePrefix.toLowerCase())) {
    avisos.push(`Pacote inesperado: ${pacote.name}. O AUMID fixo é do NitroSense V31; confira o manifesto (appIds) antes de abrir.`);
  } else if (pacote.appIds?.length && !pacote.appIds.includes("App")) {
    avisos.push(`O manifesto do pacote não expõe Application Id "App" (encontrados: ${pacote.appIds.join(", ")}). O AUMID padrão pode não abrir.`);
  }

  // 3) ClipSVC — Manual/Parado é o estado normal (serviço trigger-start em wsappx).
  const clip = sistema.clipSvc;
  let clipSvc;
  if (clip) {
    clipSvc = { name: clip.name || "ClipSVC", status: clip.status, startType: clip.startType, isAdmin: !!clip.isAdmin };
    if (String(clip.startType).toLowerCase() === "disabled") {
      avisos.push("Serviço ClipSVC desativado (StartType=Disabled): licenciamento da Store/OEM pode falhar.");
    } else if (String(clip.status).toLowerCase() !== "running") {
      notas.push(`ClipSVC ${clip.status}/${clip.startType}: estado normal para serviço de início sob demanda (trigger-start). Não é problema.`);
    }
  } else {
    clipSvc = { erro: "não foi possível consultar o serviço" };
  }

  // 4) Coerência das licenças.
  for (const l of licencasNitro) {
    if (l.bindingType && l.bindingType !== "Machine") {
      avisos.push(`Licença ${l.licenseId || l.nomeArquivo} com Binding_Type=${l.bindingType} (esperado Machine para OEM offline).`);
    }
    if (!l.temAssinatura) {
      avisos.push(`Licença ${l.licenseId || l.nomeArquivo} sem bloco de assinatura XML — arquivo incompleto/alterado.`);
    }
  }
  const oemOffline = licencasNitro.filter((l) =>
    /oem/i.test(l.licenseCategory || "") && /offline/i.test(l.licenseUsage || ""));
  if (instalado && licencasNitro.length > 0 && oemOffline.length === 0) {
    notas.push("Nenhuma licença OEM/Offline encontrada; as licenças presentes podem ser de lease/Online (renovação periódica).");
  }

  const relogio = avaliarRelogio(licencasNitro, options.agora ? new Date(options.agora) : new Date());
  if (relogio.futuro) {
    avisos.push(`Relógio do PC atrasado: a licença mais recente (${relogio.maisRecente}) está ${Math.abs(relogio.desvioMin)} min no futuro. Ajuste data/fuso/hora.`);
  }

  const estado = avisos.length > 0 ? "atencao" : "ok";

  return {
    ok: true,
    command: "nitrosense.status",
    timestampUtc: new Date().toISOString(),
    duracaoMs: Date.now() - inicio,
    estado,
    app: {
      ...NITROSENSE,
      instalado,
      versao: pacote?.version || null,
      packageFullName: pacote?.packageFullName || null,
      packageFamilyName: pacote?.packageFamilyName || NITROSENSE.packageFamilyName,
      installLocation: pacote?.installLocation || null,
      status: pacote?.status || null,
      appIds: pacote?.appIds || [],
      emExecucao: processos.length > 0,
      processos,
      pacotes,
    },
    clipSvc,
    licencas: licencasNitro.map(resumoLicenca),
    licencasRelacionadas: licencasRelacionadas.map((l) => ({
      arquivo: l.nomeArquivo,
      productId: l.productId,
      pfm: l.pfm,
      associatedPfns: l.associatedPfns,
      licenseCategory: l.licenseCategory,
      licenseUsage: l.licenseUsage,
      motivo: l.matchMotivo,
    })),
    varredura: {
      diretorio: varredura.archiveDir,
      totalXml: varredura.totalXml,
      licencasAcer: varredura.licencas.length,
      leiturasFalhas: varredura.leiturasFalhas,
    },
    relogio,
    avisos,
    notas,
    limites: {
      restaurar: "a restauração automática de licença não é suportada; use nitrosense_restaurar_licenca para gerar script elevado revisável",
      sensores: "temperatura/fan não vêm do NitroSense; use pc_sensores (LibreHardwareMonitor/ACPI)",
    },
  };
}

/* ========================================================================== */
/* Backup                                                                      */
/* ========================================================================== */

function resolverDestinoBackup(destino) {
  if (!destino || !String(destino).trim()) return DEFAULT_BACKUP_DIR;
  const d = String(destino).trim();
  if (isAbsolute(d)) return resolve(d);
  const raiz = process.env.MESTRE_PROJETO_PATH && isAbsolute(process.env.MESTRE_PROJETO_PATH)
    ? process.env.MESTRE_PROJETO_PATH
    : PROJECT_ROOT;
  return resolve(raiz, d);
}

function dentroDoClipSvc(pasta) {
  const raiz = CLIPSVC_PATHS.root.toLowerCase();
  const alvo = resolve(pasta).toLowerCase();
  return alvo === raiz || alvo.startsWith(raiz + "\\");
}

/**
 * Copia os XMLs NitroSense para uma pasta e grava manifesto com hashes.
 * Operação local de arquivo (não roda PowerShell).
 */
export function backupLicencas(options = {}) {
  const destino = resolverDestinoBackup(options.destino);
  if (dentroDoClipSvc(destino)) {
    return {
      ok: false,
      motivo: "destino_proibido",
      mensagem: "Não faça backup dentro da própria pasta ClipSVC (risco de o Windows tratar como licença ativa).",
      destino,
    };
  }

  const { licencas } = listarLicencas(options.archiveDir || CLIPSVC_PATHS.archiveApps);
  const nitro = licencas.filter((l) => l.nitro);
  if (nitro.length === 0) {
    return {
      ok: false,
      motivo: "nenhuma_licenca",
      mensagem: "Nenhuma licença do NitroSense encontrada para copiar.",
      destino,
    };
  }

  let statDestino;
  try {
    statDestino = statSync(destino);
  } catch {
    statDestino = null;
  }
  if (statDestino && !statDestino.isDirectory()) {
    return { ok: false, motivo: "destino_nao_e_pasta", mensagem: `O destino existe e não é pasta: ${destino}`, destino };
  }

  mkdirSync(destino, { recursive: true });

  const arquivos = [];
  for (const l of nitro) {
    // Preserva o nome original (<LicenseID>.xml): é o nome esperado pelo ClipSVC.
    const nome = l.nomeArquivo || `${l.licenseId || "licenca"}.xml`;
    const destinoFinal = join(destino, nome);
    copyFileSync(l.arquivo, destinoFinal);
    arquivos.push({
      arquivo: nome,
      origem: l.arquivo,
      licenseId: l.licenseId,
      contentId: l.contentId,
      productId: l.productId,
      pfm: l.pfm,
      licenseCategory: l.licenseCategory,
      licenseUsage: l.licenseUsage,
      bindingType: l.bindingType,
      issuedDate: l.issuedDate,
      sha256Origem: l.sha256,
      sha256Copia: hashArquivo(destinoFinal),
      bytes: statSync(destinoFinal).size,
    });
  }

  const manifesto = {
    tipo: "nitrosense-licencas-backup",
    versao: 1,
    geradoEm: new Date().toISOString(),
    maquina: process.env.COMPUTERNAME || null,
    usuario: process.env.USERNAME || null,
    pastaOrigem: options.archiveDir || CLIPSVC_PATHS.archiveApps,
    aviso: "Licença CLiP machine-bound (Binding_Type=Machine): este backup só é útil NA MESMA máquina. Contém hash de hardware; não publique nem versione.",
    arquivos,
  };
  const manifestoPath = join(destino, "nitrosense-backup-manifest.json");
  writeFileSync(manifestoPath, JSON.stringify(manifesto, null, 2), "utf8");

  return {
    ok: true,
    destino,
    manifesto: manifestoPath,
    quantidade: arquivos.length,
    arquivos: arquivos.map((a) => a.arquivo),
    detalhes: arquivos,
    aviso: manifesto.aviso,
  };
}

/* ========================================================================== */
/* Restauração (somente PREPARAÇÃO; nada de clipup pelo MCP)                   */
/* ========================================================================== */

/** Valida um XML informado pelo usuário como licença NitroSense íntegra. */
export function validarArquivoLicenca(arquivo) {
  if (!arquivo || typeof arquivo !== "string") {
    return { ok: false, motivo: "arquivo_obrigatorio" };
  }
  const abs = resolve(arquivo);
  if (!existsSync(abs)) return { ok: false, motivo: "nao_encontrado", arquivo: abs };
  if (extname(abs).toLowerCase() !== ".xml") {
    return { ok: false, motivo: "extensao_invalida", arquivo: abs, mensagem: "Informe um arquivo .xml." };
  }
  let conteudo;
  try {
    conteudo = readFileSync(abs, "utf8");
  } catch (err) {
    return { ok: false, motivo: "leitura_falhou", arquivo: abs, erro: err?.message || String(err) };
  }
  let info;
  try {
    info = analisarLicencaXml(abs, conteudo);
  } catch (err) {
    return { ok: false, motivo: "xml_invalido", arquivo: abs, erro: err?.message || String(err) };
  }
  const cls = classificarLicenca(info);
  if (!cls.nitro) {
    return {
      ok: false,
      motivo: "nao_e_nitrosense",
      arquivo: abs,
      matchMotivo: cls.motivo,
      pfm: info.pfm,
      associatedPfns: info.associatedPfns,
      productId: info.productId,
      mensagem: "O XML não corresponde ao PFM/ProductID do NitroSense.",
    };
  }
  if (!info.temAssinatura || !info.temSplicense) {
    return {
      ok: false,
      motivo: "licenca_incompleta",
      arquivo: abs,
      licenca: resumoLicenca({ ...info, nitro: true, matchMotivo: cls.motivo }),
      mensagem: "Faltam Signature e/ou SPLicenseBlock: arquivo alterado ou incompleto; o ClipSVC vai rejeitar.",
    };
  }
  return {
    ok: true,
    arquivo: abs,
    licenca: resumoLicenca({ ...info, nitro: true, matchMotivo: cls.motivo }),
  };
}

function conferirManifesto(arquivo) {
  const pasta = dirname(arquivo);
  const manifestoPath = join(pasta, "nitrosense-backup-manifest.json");
  if (!existsSync(manifestoPath)) return { manifesto: false };
  try {
    const manifesto = JSON.parse(readFileSync(manifestoPath, "utf8"));
    const hashAtual = hashArquivo(arquivo);
    const nome = basename(arquivo);
    const entrada = (manifesto.arquivos || []).find((a) => a.arquivo === nome);
    if (!entrada) return { manifesto: true, encontrado: false, hashAtual };
    return {
      manifesto: true,
      encontrado: true,
      hashConfere: entrada.sha256Copia === hashAtual || entrada.sha256Origem === hashAtual,
      hashAtual,
      hashEsperado: entrada.sha256Copia || entrada.sha256Origem,
    };
  } catch (err) {
    return { manifesto: true, erro: err?.message || String(err) };
  }
}

function psLiteral(valor) {
  return `'${String(valor).replace(/'/g, "''")}'`;
}

/**
 * Gera (não executa) um .ps1 elevado e revisável para depositar a licença no
 * ClipSVC. O script só roda ClipUp com a flag explícita -ExecutarClipUp.
 */
export function prepararRestauracao(options = {}) {
  const validacao = validarArquivoLicenca(options.arquivo);
  if (!validacao.ok) return validacao;

  const arquivo = validacao.arquivo;
  const licenca = validacao.licenca;
  const conferencia = conferirManifesto(arquivo);

  const pastaSaida = options.pastaSaida
    ? (isAbsolute(options.pastaSaida) ? resolve(options.pastaSaida) : resolve(PROJECT_ROOT, options.pastaSaida))
    : DEFAULT_RESTORE_DIR;
  mkdirSync(pastaSaida, { recursive: true });

  const nomeDestino = `${licenca.licenseId || basename(arquivo, ".xml")}.xml`;
  const scriptPath = join(pastaSaida, "restaurar-licenca-nitrosense.ps1");

  const script = [
    "<#",
    "  Restauracao de licenca CLiP do Acer NitroSense — gerado pelo Mestre do PC.",
    "",
    "  SEGURANCA:",
    "   - Licenca machine-bound (Binding_Type=Machine): funciona SOMENTE nesta maquina.",
    "   - Nao edite o XML: DigestValue/assinatura/hash de hardware invalidam qualquer alteracao.",
    "   - Este script nao e assinado; revise antes de rodar. Ele apenas copia o XML para",
    "     ClipSVC\\Install\\Migration e, com -ExecutarClipUp, roda o ClipUp da mesma forma",
    "     que a tarefa agendada do Windows 'License Validation' (ClipUp.exe -p -s -o).",
    "#>",
    "[CmdletBinding()]",
    "param(",
    `  [string]$LicencaXml = ${psLiteral(arquivo)},`,
    `  [string]$NomeDestino = ${psLiteral(nomeDestino)},`,
    "  [switch]$ExecutarClipUp,",
    "  [switch]$Force",
    ")",
    "$ErrorActionPreference = 'Stop'",
    "try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }",
    "",
    "function Test-Admin {",
    "  $id = [Security.Principal.WindowsIdentity]::GetCurrent()",
    "  (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)",
    "}",
    "",
    "if (-not (Test-Admin)) {",
    "  Write-Host 'Elevando como administrador (UAC)...' -ForegroundColor Yellow",
    "  $a = @('-NoProfile','-ExecutionPolicy','Bypass','-File',('\"{0}\"' -f $PSCommandPath))",
    "  Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $a",
    "  exit 0",
    "}",
    "",
    "Write-Host '=== Restauracao de licenca NitroSense (CLiP) ===' -ForegroundColor Cyan",
    "if (-not $Force) {",
    "  Write-Host 'ATENCAO: valido SOMENTE na mesma maquina que emitiu a licenca.' -ForegroundColor Yellow",
    "  $resposta = Read-Host 'Digite RESTAURAR para continuar'",
    "  if ($resposta -ne 'RESTAURAR') { Write-Host 'Cancelado pelo usuario.' -ForegroundColor Yellow; exit 2 }",
    "}",
    "",
    "if (-not (Test-Path -LiteralPath $LicencaXml)) { throw \"Arquivo nao encontrado: $LicencaXml\" }",
    "$migracao = Join-Path $env:ProgramData 'Microsoft\\Windows\\ClipSVC\\Install\\Migration'",
    "New-Item -ItemType Directory -Force -Path $migracao | Out-Null",
    "$destino = Join-Path $migracao $NomeDestino",
    "Copy-Item -LiteralPath $LicencaXml -Destination $destino -Force",
    "Write-Host \"Licenca depositada em: $destino\" -ForegroundColor Green",
    "",
    "try { Start-Service -Name ClipSVC -ErrorAction SilentlyContinue } catch { }",
    "",
    "if ($ExecutarClipUp) {",
    "  $clipup = Join-Path $env:WINDIR 'System32\\ClipUp.exe'",
    "  Write-Host 'Rodando ClipUp.exe -p -s -o (mesma linha da tarefa License Validation)...' -ForegroundColor Cyan",
    "  & $clipup -p -s -o",
    "  Write-Host \"ClipUp finalizado (exit $LASTEXITCODE).\" -ForegroundColor Green",
    "} else {",
    "  Write-Host 'Arquivo depositado. ClipUp NAO executado (reexecute com -ExecutarClipUp para tentar o processamento).' -ForegroundColor Yellow",
    "  Write-Host 'Depois: abra o NitroSense, confira a licenca e, se preciso, reinicie o PC.' -ForegroundColor Yellow",
    "}",
    "Write-Host 'Concluido.' -ForegroundColor Cyan",
    "",
  ].join("\r\n");

  // BOM UTF-8: o Windows PowerShell 5.1 le .ps1 sem BOM como ANSI.
  writeFileSync(scriptPath, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(script, "utf8")]));

  return {
    ok: true,
    arquivo,
    scriptPath,
    nomeDestino,
    pastaMigration: CLIPSVC_PATHS.migration,
    clipUp: CLIPSVC_PATHS.clipUp,
    manifesto: conferencia,
    licenca,
    instrucoes: [
      `1. Revise o script gerado: ${scriptPath}`,
      "2. Clique com o botao direito > 'Executar com PowerShell' como administrador (ou rode em um PowerShell elevado).",
      "3. O script pede a palavra RESTAURAR, copia o XML para ClipSVC\\Install\\Migration e so roda o ClipUp se voce passar -ExecutarClipUp.",
      "4. Abra o NitroSense para conferir; se necessario reinicie o PC.",
      "5. Em maquina diferente, nao funciona: a licenca e machine-bound. Nesse caso, instale o NitroSense e ative online.",
    ],
    avisos: [
      "O processamento do ClipSVC via pasta Migration/ClipUp nao e um fluxo de restauracao documentado pela Microsoft; e o mesmo mecanismo usado internamente, sem garantia apos updates.",
      "Nao edite o XML.",
    ],
  };
}
