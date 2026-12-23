import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { precisaUac, codificarComando, tituloSeguro, scriptJanelaAdmin, comandoComUac } from "./elevacao.js";
import { CODIGO_SAIDA, LIMITE_LINHA_COMANDO, envolverComando } from "./ps-job.js";

const here = dirname(fileURLToPath(import.meta.url));

function decodificar(cmd) {
  const m = cmd.match(/'-EncodedCommand', '([A-Za-z0-9+/=]+)'/);
  assert.ok(m, "comando sem -EncodedCommand");
  return Buffer.from(m[1], "base64").toString("utf16le");
}

test("UAC só para requerAdmin com o launcher sem admin", () => {
  assert.equal(precisaUac({ requerAdmin: true }, false), true);
  assert.equal(precisaUac({ requerAdmin: true }, true), false);
  assert.equal(precisaUac({ requerAdmin: false }, false), false);
  assert.equal(precisaUac({}, false), false);
  assert.equal(precisaUac(null, false), false);
  assert.equal(precisaUac(undefined, false), false);
});

test("-EncodedCommand é UTF-16LE em base64", () => {
  const b64 = codificarComando("Write-Host 'olá'");
  assert.equal(Buffer.from(b64, "base64").toString("utf16le"), "Write-Host 'olá'");
});

test("título não fecha as aspas simples nem injeta código", () => {
  for (const ruim of ["x'; Start-Process calc; '", "a`b$(calc)", "x’+(calc)+’", "\"; calc", "linha\nnova"]) {
    const t = tituloSeguro(ruim);
    assert.doesNotMatch(t, /['’`$";\n]/, ruim);
  }
  assert.equal(tituloSeguro("Limpar TEMP do Windows"), "Limpar TEMP do Windows");
  assert.equal(tituloSeguro(""), "comando do Mestre");
  assert.ok(tituloSeguro("a".repeat(500)).length <= 80);
});

test("janela de admin roda o comando, mostra erro e espera Enter", () => {
  const s = scriptJanelaAdmin("Clear-DnsClientCache", "Limpar DNS");
  assert.match(s, /WindowTitle = 'Mestre do PC \(admin\): Limpar DNS'/);
  assert.match(s, /\ntry \{\nClear-DnsClientCache\n\} catch \{/);
  assert.match(s, /Read-Host 'Pronto\. Pressione Enter para fechar esta janela'/);
});

test("launcher pede UAC sem arquivo temporário e sai com 10 ou 1", () => {
  const cmd = comandoComUac("Clear-DnsClientCache", "Limpar DNS");
  assert.match(cmd, /Start-Process -FilePath 'powershell\.exe' -Verb RunAs -ArgumentList \$__mestreArgs -ErrorAction Stop/);
  assert.match(cmd, new RegExp(`exit ${CODIGO_SAIDA.ABERTO_COMO_ADMIN}\\n`));
  assert.match(cmd, new RegExp(`exit ${CODIGO_SAIDA.FALHOU}\\n`));
  assert.doesNotMatch(cmd, /\$env:TEMP|Out-File|Set-Content|\.ps1/);
  // O comando original só existe codificado: nada dele aparece cru na linha.
  assert.doesNotMatch(cmd, /Clear-DnsClientCache/);
  assert.match(decodificar(cmd), /\nClear-DnsClientCache\n/);
});

test("todas as operações requerAdmin cabem na linha de comando depois do UAC", async () => {
  const cat = JSON.parse(await readFile(join(here, "allowed-operations.json"), "utf8"));
  const ops = [...cat.operations, ...cat.templates].filter((o) => o.requerAdmin === true);
  assert.ok(ops.length > 0);
  for (const op of ops) {
    const base = op.command || op.pattern;
    // Pior caso de template: cada parâmetro com 1024 caracteres (limite do validateParam).
    const cheio = base.replace(/\{\{[A-Z_]+\}\}/g, "x".repeat(1024));
    const final = envolverComando(comandoComUac(cheio, op.title || op.id));
    assert.ok(final.length < LIMITE_LINHA_COMANDO, `${op.id}: ${final.length}`);
    assert.equal(decodificar(final).includes(cheio), true, op.id);
  }
});

test("Register-MestreTask registra o launcher sem admin", async () => {
  const s = await readFile(join(here, "..", "scripts", "Register-MestreTask.ps1"), "utf8");
  assert.match(s, /-RunLevel Limited/);
  assert.doesNotMatch(s, /-RunLevel Highest/);
});

test("Windows: o PowerShell entende o script do UAC e o da janela de admin", { skip: process.platform !== "win32" && "só roda no Windows" }, async () => {
  const { spawnSync } = await import("node:child_process");
  const externo = envolverComando(comandoComUac("Get-Date | Out-Null", "Teste de sintaxe"));
  const interno = scriptJanelaAdmin("Get-Date | Out-Null", "Teste de sintaxe");
  for (const script of [externo, interno]) {
    // Só analisa (ParseInput); nada é executado e nenhum UAC é pedido.
    const checagem = `$e = $null; [void][System.Management.Automation.Language.Parser]::ParseInput([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${codificarComando(script)}')), [ref]$null, [ref]$e); if ($e.Count) { $e | ForEach-Object { $_.Message }; exit 1 }; exit 0`;
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", codificarComando(checagem)], { encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  }
});

test("ativador registra a tarefa Limited antes de subir o launcher e nunca o sobe direto elevado", async () => {
  const s = await readFile(join(here, "..", "scripts", "ativar-atualizar-tudo.ps1"), "utf8");
  const registro = s.indexOf("& $registerScript -InstallDir $ProjectRoot");
  const inicio = s.indexOf("Start-ScheduledTask -TaskName $launcherTask");
  assert.ok(registro > 0 && inicio > 0, "registro e início da tarefa precisam existir");
  assert.ok(registro < inicio, "a tarefa Limited tem de ser registrada antes de subir o launcher");
  assert.match(s, /\$t\.Principal\.RunLevel\)" -eq 'Limited'/);
  // O ativador roda elevado: subir o node daqui daria admin ao launcher.
  assert.doesNotMatch(s, /Start-Process -FilePath \$nodeExe/);
});

test("aviso de permissão não manda abrir o Mestre como administrador", async () => {
  const s = await readFile(join(here, "ps-job.js"), "utf8");
  assert.doesNotMatch(s, /Inicie o Mestre do PC como administrador/);
  assert.match(s, /Não abra o Mestre como administrador/);
});

test("promover admin é idempotente: checa o grupo por SID antes de adicionar", async () => {
  const cat = JSON.parse(await readFile(join(here, "allowed-operations.json"), "utf8"));
  const op = [...cat.operations, ...cat.templates].find((o) => o.id === "adm_local_promover_admin");
  assert.ok(op?.pattern, "operação ausente no catálogo");
  const p = op.pattern;
  const iCheck = p.indexOf("Get-LocalGroupMember");
  const iAdd = p.indexOf("Add-LocalGroupMember");
  assert.ok(iCheck >= 0 && iAdd >= 0 && iCheck < iAdd, "deve checar a associação antes de adicionar ao grupo");
  assert.match(p, /Get-LocalUser -Name '\{\{USUARIO\}\}' -ErrorAction Stop\)\.SID\.Value/);
  assert.match(p, /Where-Object \{ \$_\.[A-Za-z]+\.Value -eq \$s \}/);
  assert.match(p, /Add-LocalGroupMember -Group \$g -Member '\{\{USUARIO\}\}' -ErrorAction Stop/);
});

test("comandos que alteram o sistema ou só leem como admin estão marcados para pedir UAC", async () => {
  const cat = JSON.parse(await readFile(join(here, "allowed-operations.json"), "utf8"));
  const porId = new Map([...cat.operations, ...cat.templates].map((o) => [o.id, o]));
  // Revisão de 07/12/2026 (docs/LAUNCHER-SEM-ADMIN.md): sem a marcação eles
  // falhariam por falta de permissão com o launcher sem admin.
  const ids = [
    "atualizar_assinaturas_defender", "atualizar_definicoes_do_defender", "scan_rapido_com_defender", "scan_completo_com_defender",
    "chkdsk_verificacao_rapida", "otimizar_desfragmentar_disco", "trim_ssd", "ssd_otimizar_trim_todos_drives", "adm_local_otimizar_disco",
    "flush_e_renovar_ip", "rede_flush_renew_ip", "adm_local_reset_rede",
    "dns_cloudflare_seguro_1_1_1_1", "dns_google_8_8_8_8", "dns_opendns_familia", "restaurar_dns_automatico_dhcp",
    "desativar_ipv6", "ativar_firewall_em_todos_os_perfis", "adm_local_liberar_porta", "adm_local_reiniciar_servico",
    "remover_telemetria_da_microsoft", "adm_local_limpar_winsxs", "ativar_bloqueio_script_powershell_constrained",
    "remover_cortana", "uwp_reinstalar_todos_apps_padrao", "agendar_tarefa_de_limpeza_diaria", "reiniciar_para_bios_uefi",
    "adm_local_promover_admin", "perf_excluir_conta_local", "chown_user_group", "alterar_proprietario_administradores", "perf_tomar_posse",
    "chown_user_only", "alterar_proprietario_takeown",
    "listar_todos_os_apps_instalados", "exportar_lista_de_apps_instalados", "uwp_listar_todos_apps", "sombras_vss_listar",
  ];
  assert.equal(ids.length, 38);
  for (const id of ids) assert.equal(porId.get(id)?.requerAdmin, true, id);
  // Dependem do caminho: nos arquivos do usuário não precisam de admin.
  for (const id of ["chmod_644", "conceder_permissao_total", "verificar_permissoes_icacls", "desabilitar_tarefa_agendada"]) {
    assert.notEqual(porId.get(id)?.requerAdmin, true, id);
  }
});
