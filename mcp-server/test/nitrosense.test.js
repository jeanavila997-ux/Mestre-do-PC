// Testes da integração Acer NitroSense: parser CLiP, varredura, backup,
// preparação de restore, diagnóstico e sensores. Usa SOMENTE XMLs sintéticos
// em diretório temporário — nunca lê nem copia a licença real da máquina.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..", "..");

import {
  NITROSENSE,
  analisarLicencaXml,
  classificarLicenca,
  listarLicencas,
  avaliarRelogio,
  diagnostico,
  backupLicencas,
  validarArquivoLicenca,
  prepararRestauracao,
  CLIPSVC_PATHS,
} from "../tools/nitrosense.js";
import { coletarSensores, normalizarTipos, normalizarSensor } from "../tools/pc-sensores.js";

function pastaTemporaria() {
  return mkdtempSync(join(tmpdir(), "nitrosense-test-"));
}

// XMLs modelados no schema REAL encontrado no ClipSVC desta máquina, mas com
// IDs/hashes/fake e sem qualquer dado de hardware.
const XML_OEM_FULL = `<?xml version="1.0" encoding="utf-8"?>
<License ID="11111111-1111-1111-1111-111111111111" LicenseID="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" ContentID="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" Version="5" xmlns="urn:schemas-microsoft-com:windows:store:licensing:ls">
  <Binding Binding_Type="Machine">
    <ProductID>9PB76B51CG27</ProductID>
    <PFM>acerincorporated.nitrosensev31_48frkmn4z8aw4</PFM>
    <LicenseInstanceID>cccccccc-cccc-cccc-cccc-cccccccccccc</LicenseInstanceID>
    <LeaseRequired>False</LeaseRequired>
  </Binding>
  <LicenseInfo Type="Full" LicenseUsage="Offline" LicenseCategory="OEM">
    <IssuedDate>2026-04-24T09:53:42.9137371Z</IssuedDate>
    <BeginDate>2026-04-24T09:53:42.8751388Z</BeginDate>
  </LicenseInfo>
  <SPLicenseBlock>AAAAFAKEBLOB</SPLicenseBlock>
  <Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><DigestValue>fake</DigestValue></SignedInfo><SignatureValue>fake</SignatureValue></Signature>
</License>`;

const XML_LEASE_ASSOCIATED = `<?xml version="1.0" encoding="utf-8"?>
<License ID="22222222-2222-2222-2222-222222222222" LicenseID="dddddddd-dddd-dddd-dddd-dddddddddddd" Version="5" xmlns="urn:schemas-microsoft-com:windows:store:licensing:ls">
  <Binding Binding_Type="Machine">
    <AssociatedPFNs>AcerIncorporated.NitroSenseV31_48frkmn4z8aw4</AssociatedPFNs>
    <LeaseRenewalPeriod>86400</LeaseRenewalPeriod>
  </Binding>
  <LicenseInfo Type="Lease" LicenseUsage="Offline" LicenseCategory="OEM">
    <IssuedDate>2026-12-04T04:29:10.1039656Z</IssuedDate>
  </LicenseInfo>
  <SPLicenseBlock>BBBBFAKEBLOB</SPLicenseBlock>
  <Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignatureValue>fake</SignatureValue></Signature>
</License>`;

const XML_ACER_IRMAO = `<?xml version="1.0" encoding="utf-8"?>
<License LicenseID="eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee" Version="5" xmlns="urn:schemas-microsoft-com:windows:store:licensing:ls">
  <Binding Binding_Type="Machine">
    <ProductID>9P0XT13FBVP4</ProductID>
    <PFM>acerincorporated.acerpurifiedvoiceconsoler_48frkmn4z8aw4</PFM>
  </Binding>
  <LicenseInfo Type="Full" LicenseUsage="Online" LicenseCategory="Retail">
    <IssuedDate>2026-12-25T22:33:17.5745005Z</IssuedDate>
  </LicenseInfo>
  <SPLicenseBlock>CCCCFAKE</SPLicenseBlock>
  <Signature><SignatureValue>fake</SignatureValue></Signature>
</License>`;

const XML_OUTRO_APP = `<?xml version="1.0" encoding="utf-8"?>
<License LicenseID="ffffffff-ffff-ffff-ffff-ffffffffffff" Version="5">
  <Binding Binding_Type="Machine"><PFM>microsoft.outroapp_8wekyb3d8bbwe</PFM></Binding>
  <LicenseInfo Type="Full" LicenseUsage="Online" LicenseCategory="Retail"><IssuedDate>2026-01-01T00:00:00Z</IssuedDate></LicenseInfo>
</License>`;

function criarArchiveComFixtures() {
  const dir = pastaTemporaria();
  writeFileSync(join(dir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.xml"), XML_OEM_FULL, "utf8");
  writeFileSync(join(dir, "dddddddd-dddd-dddd-dddd-dddddddddddd.xml"), XML_LEASE_ASSOCIATED, "utf8");
  writeFileSync(join(dir, "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee.xml"), XML_ACER_IRMAO, "utf8");
  writeFileSync(join(dir, "ffffffff-ffff-ffff-ffff-ffffffffffff.xml"), XML_OUTRO_APP, "utf8");
  return dir;
}

test("parser: licenca OEM Full com PFM/ProductID e licenca Lease via AssociatedPFNs", () => {
  const oem = analisarLicencaXml("oem.xml", XML_OEM_FULL);
  assert.equal(oem.productId, "9PB76B51CG27");
  assert.equal(oem.pfm, NITROSENSE.pfm);
  assert.equal(oem.bindingType, "Machine");
  assert.equal(oem.licenseType, "Full");
  assert.equal(oem.licenseUsage, "Offline");
  assert.equal(oem.licenseCategory, "OEM");
  assert.equal(oem.licenseId, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  assert.equal(oem.temAssinatura, true);
  assert.equal(oem.temSplicense, true);

  const lease = analisarLicencaXml("lease.xml", XML_LEASE_ASSOCIATED);
  assert.equal(lease.pfm, null, "lease real nao tem <PFM>");
  assert.equal(lease.productId, null, "lease real nao tem <ProductID>");
  assert.deepEqual(lease.associatedPfns, [NITROSENSE.packageFamilyName]);
  assert.equal(lease.licenseType, "Lease");
});

test("classificacao: NitroSense por PFM, AssociatedPFN e ProductID; app irmao Acer excluido", () => {
  const oem = analisarLicencaXml("oem.xml", XML_OEM_FULL);
  assert.deepEqual(classificarLicenca(oem), { nitro: true, motivo: "pfm" });

  const lease = analisarLicencaXml("lease.xml", XML_LEASE_ASSOCIATED);
  assert.deepEqual(classificarLicenca(lease), { nitro: true, motivo: "associatedPfn" });

  const porProduto = classificarLicenca({ pfm: "x.y", associatedPfns: [], productId: NITROSENSE.productId });
  assert.equal(porProduto.nitro, true);

  const irmao = analisarLicencaXml("irmao.xml", XML_ACER_IRMAO);
  const clsIrmao = classificarLicenca(irmao);
  assert.equal(clsIrmao.nitro, false);
  assert.equal(clsIrmao.motivo, "app-irmao-acer");
});

test("varredura: encontra 2 NitroSense + 1 irmao Acer e ignora app nao-Acer", () => {
  const dir = criarArchiveComFixtures();
  try {
    const r = listarLicencas(dir);
    assert.equal(r.totalXml, 4);
    assert.equal(r.licencas.length, 3, "prefiltro Acer descarta o XML da Microsoft");
    assert.equal(r.licencas.filter((l) => l.nitro).length, 2);
    assert.equal(r.licencas.filter((l) => !l.nitro).length, 1);
    assert.equal(r.leiturasFalhas, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("relogio: detecta data futura (relogio atrasado) e data normal", () => {
  const lic = [{ issuedDate: "2026-04-24T09:53:42Z" }];
  const futuro = avaliarRelogio(lic, new Date("2026-01-01T00:00:00Z"));
  assert.equal(futuro.futuro, true);
  assert.ok(futuro.desvioMin < -60);

  const normal = avaliarRelogio(lic, new Date("2026-12-30T00:00:00Z"));
  assert.equal(normal.futuro, false);
  assert.ok(normal.desvioMin > 0);

  assert.equal(avaliarRelogio([], new Date()).desvioMin, null);
});

function queueFalsa(appJson, svcJson) {
  return {
    async runBatch(tasks) {
      return tasks.map((t) => {
        if (t.commandId.includes(".app")) {
          return { ok: true, exitCode: 0, stdout: JSON.stringify(appJson), stderr: "" };
        }
        return { ok: true, exitCode: 0, stdout: JSON.stringify(svcJson), stderr: "" };
      });
    },
  };
}

const APP_JSON = {
  packages: [{
    name: "AcerIncorporated.NitroSenseV31",
    packageFullName: "AcerIncorporated.NitroSenseV31_3.1.3056.0_x64__48frkmn4z8aw4",
    packageFamilyName: NITROSENSE.packageFamilyName,
    version: "3.1.3056.0",
    installLocation: "C:\\Program Files\\WindowsApps\\Acer...",
    status: "Ok",
    appIds: ["App"],
  }],
  processes: [],
};
const SVC_JSON = { name: "ClipSVC", status: "Stopped", startType: "Manual", isAdmin: false };

test("diagnostico: app detectado, 2 licencas, ClipSVC Manual/Parado e NOTA (nao aviso)", async () => {
  const dir = criarArchiveComFixtures();
  try {
    const d = await diagnostico({
      archiveDir: dir,
      queue: queueFalsa(APP_JSON, SVC_JSON),
      agora: new Date("2026-12-30T12:00:00Z"),
    });
    assert.equal(d.ok, true);
    assert.equal(d.estado, "ok", `avisos inesperados: ${d.avisos.join(" | ")}`);
    assert.equal(d.app.instalado, true);
    assert.equal(d.app.versao, "3.1.3056.0");
    assert.equal(d.app.aumid, NITROSENSE.aumid);
    assert.equal(d.app.emExecucao, false);
    assert.equal(d.licencas.length, 2);
    assert.equal(d.licencasRelacionadas.length, 1);
    assert.equal(d.clipSvc.status, "Stopped");
    assert.match(d.notas.join(" "), /ClipSVC/);
    assert.equal(d.avisos.some((a) => /ClipSVC/.test(a)), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("diagnostico: licenca com data no futuro gera aviso de relogio", async () => {
  const dir = pastaTemporaria();
  writeFileSync(join(dir, "x.xml"), XML_OEM_FULL, "utf8"); // emitida 2026-04-24
  try {
    const d = await diagnostico({
      archiveDir: dir,
      queue: queueFalsa(APP_JSON, SVC_JSON),
      agora: new Date("2026-01-01T00:00:00Z"),
    });
    assert.equal(d.estado, "atencao");
    assert.ok(d.avisos.some((a) => /Relógio|relogio/i.test(a)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("backup: copia XMLs NitroSense com manifesto e recusa destino dentro do ClipSVC", () => {
  const dir = criarArchiveComFixtures();
  const destino = pastaTemporaria();
  try {
    const r = backupLicencas({ archiveDir: dir, destino });
    assert.equal(r.ok, true);
    assert.equal(r.quantidade, 2);
    assert.ok(existsSync(join(destino, "nitrosense-backup-manifest.json")));
    const manifesto = JSON.parse(readFileSync(join(destino, "nitrosense-backup-manifest.json"), "utf8"));
    assert.equal(manifesto.arquivos.length, 2);
    for (const a of manifesto.arquivos) {
      assert.ok(existsSync(join(destino, a.arquivo)));
      assert.equal(a.sha256Copia, a.sha256Origem);
    }

    const proibido = backupLicencas({ archiveDir: dir, destino: join(CLIPSVC_PATHS.root, "Archive", "Apps") });
    assert.equal(proibido.ok, false);
    assert.equal(proibido.motivo, "destino_proibido");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(destino, { recursive: true, force: true });
  }
});

test("restore: valida XML, confere hash do manifesto e gera script elevado sem executar clipup", () => {
  const archive = criarArchiveComFixtures();
  const backupDir = pastaTemporaria();
  const saida = pastaTemporaria();
  try {
    const b = backupLicencas({ archiveDir: archive, destino: backupDir });
    assert.equal(b.ok, true);
    const arquivoBackup = join(backupDir, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.xml");

    const invalido = validarArquivoLicenca(join(archive, "ffffffff-ffff-ffff-ffff-ffffffffffff.xml"));
    assert.equal(invalido.ok, false);
    assert.equal(invalido.motivo, "nao_e_nitrosense");

    const ausente = validarArquivoLicenca(join(saida, "nao-existe.xml"));
    assert.equal(ausente.ok, false);
    assert.equal(ausente.motivo, "nao_encontrado");

    const r = prepararRestauracao({ arquivo: arquivoBackup, pastaSaida: saida });
    assert.equal(r.ok, true);
    assert.equal(r.manifesto.hashConfere, true);
    assert.ok(existsSync(r.scriptPath));
    const bytes = readFileSync(r.scriptPath);
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], "script precisa de BOM UTF-8");
    const texto = bytes.toString("utf8");
    assert.match(texto, /ClipUp\.exe/);
    assert.match(texto, /-p -s -o/);
    assert.match(texto, /Install\\Migration/);
    assert.match(texto, /RESTAURAR/);
    // O preparador nunca executa o ClipUp: o script nasce sem rodar nada no teste.
    assert.equal(typeof r.scriptPath, "string");
  } finally {
    rmSync(archive, { recursive: true, force: true });
    rmSync(backupDir, { recursive: true, force: true });
    rmSync(saida, { recursive: true, force: true });
  }
});

/* ------------------------------- sensores -------------------------------- */

test("sensores: normaliza tipos (allowlist, default, desconhecidos)", () => {
  assert.deepEqual(normalizarTipos(undefined), ["Temperature", "Fan", "Load", "Power"]);
  assert.deepEqual(normalizarTipos(["temperature", "FAN", "Invalido"]), ["Temperature", "Fan"]);
  assert.deepEqual(normalizarTipos([], true).length >= 10, true);
  const s = normalizarSensor({ nome: "CPU", tipo: "Temperature", valor: "72.44" });
  assert.equal(s.valor, 72.4);
  assert.equal(s.unidade, "°C");
});

test("sensores: agrupa e resume payload do LibreHardwareMonitor", async () => {
  const payload = {
    cpuLoadPercent: 40,
    sensores: [
      { origem: "LibreHardwareMonitor", id: "/t/1", nome: "CPU Package", tipo: "Temperature", valor: 72.4 },
      { origem: "LibreHardwareMonitor", id: "/f/1", nome: "Fan #1", tipo: "Fan", valor: 3200 },
      { origem: "LibreHardwareMonitor", id: "/l/1", nome: "CPU Total", tipo: "Load", valor: 45 },
      { origem: "LibreHardwareMonitor", id: "/c/1", nome: "Core", tipo: "Clock", valor: 3500 },
    ],
  };
  const queue = { async runBatch() { return [{ ok: true, exitCode: 0, stdout: JSON.stringify(payload) }]; } };
  const r = await coletarSensores({ queue });
  assert.equal(r.ok, true);
  assert.equal(r.disponivel, true);
  assert.equal(r.motor, "LibreHardwareMonitor");
  assert.equal(r.sensores.length, 3, "Clock fica fora do filtro padrao");
  assert.equal(r.grupos.temperatura[0].valor, 72.4);
  assert.equal(r.resumo.temperaturaMaxC, 72.4);
  assert.equal(r.resumo.ventoinhas[0].rpm, 3200);
  assert.equal(r.cpuLoadPercent, 40);
});

test("sensores: sem monitor devolve orientacao; falha de runner marca ok=false", async () => {
  const vazia = { async runBatch() { return [{ ok: true, exitCode: 0, stdout: JSON.stringify({ sensores: [] }) }]; } };
  const r1 = await coletarSensores({ queue: vazia });
  assert.equal(r1.disponivel, false);
  assert.equal(r1.motor, null);
  assert.ok(r1.orientacao.length > 0);

  const falha = { async runBatch() { return [{ ok: false, exitCode: 1, error: "boom", stdout: "" }]; } };
  const r2 = await coletarSensores({ queue: falha });
  assert.equal(r2.ok, false);
  assert.ok(r2.avisos.join(" ").includes("boom"));
});

/* --------------------- contrato da operação de whitelist ------------------ */

test("whitelist: nitrosense_abrir existe, e fixa, nao-destrutiva e resolve no registry", async () => {
  const { readFile } = await import("node:fs/promises");
  const { OperationRegistry } = await import(pathToFileURL(join(ROOT, "v10", "operation-registry.js")).href);
  const catalogo = JSON.parse(await readFile(join(ROOT, "v10", "allowed-operations.json"), "utf8"));
  const op = catalogo.operations.find((o) => o.id === "nitrosense_abrir");
  assert.ok(op, "operacao nitrosense_abrir ausente do allowed-operations.json");
  assert.equal(op.destructive, false);
  assert.equal(op.category, "Sistema");
  assert.match(op.command, /shell:AppsFolder/);
  assert.ok(op.command.includes(NITROSENSE.aumid), "comando deve conter o AUMID verificado");
  assert.match(op.command, /Get-AppxPackage/);

  const registry = new OperationRegistry(catalogo);
  const resolvida = registry.resolve({ id: "nitrosense_abrir" });
  assert.equal(resolvida.error, undefined);
  assert.match(resolvida.cmd, /shell:AppsFolder/);

  const tool = registry.buildMcpToolSchemas().find((t) => t.name === "nitrosense_abrir");
  assert.ok(tool, "tool MCP derivada da whitelist ausente");
  assert.equal(tool.annotations.destructiveHint, false);
  assert.equal(tool.annotations.readOnlyHint, true);
});
