// Elevação por operação (UAC), para o launcher rodar sem administrador.
//
// Antes, a tarefa agendada subia o launcher com RunLevel Highest e todo comando
// rodava como admin. Como o painel HTTP só tem defesas contra o navegador, um
// programa comum no mesmo usuário conseguia o token de sessão (forjando os
// cabeçalhos Sec-Fetch-*) e rodava comandos de administrador sem UAC.
//
// Agora o launcher roda como usuário comum. A operação marcada com
// requerAdmin no catálogo abre uma janela nova do PowerShell com UAC visível
// (Start-Process -Verb RunAs) e roda lá dentro, como já faz o
// scripts/admin-tools.ps1. O comando vai em -EncodedCommand, sem arquivo
// temporário: um arquivo em %TEMP% poderia ser trocado por outro processo do
// usuário entre a escrita e a execução elevada.
//
// O launcher devolve CODIGO_SAIDA.ABERTO_COMO_ADMIN (10): o resultado real fica
// na janela de administrador, que espera Enter antes de fechar.

import { CODIGO_SAIDA } from "./ps-job.js";

/** Operação requerAdmin com o launcher sem admin: vai pela janela com UAC. */
export function precisaUac(op, launcherElevado) {
  return !!(op && op.requerAdmin === true && !launcherElevado);
}

/** -EncodedCommand do PowerShell: UTF-16LE em base64. */
export function codificarComando(script) {
  return Buffer.from(String(script), "utf16le").toString("base64");
}

/** Título seguro para aparecer entre aspas simples no PowerShell. */
export function tituloSeguro(titulo) {
  const limpo = String(titulo || "comando do Mestre")
    .replace(/[^\p{L}\p{N} _.,()/+-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return limpo || "comando do Mestre";
}

/** Script que roda dentro da janela de administrador. */
export function scriptJanelaAdmin(cmd, titulo) {
  const t = tituloSeguro(titulo);
  return [
    `try { $Host.UI.RawUI.WindowTitle = 'Mestre do PC (admin): ${t}' } catch { }`,
    "try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }",
    "$ProgressPreference = 'SilentlyContinue'",
    `Write-Host '===== ${t} =====' -ForegroundColor Cyan`,
    "try {",
    String(cmd),
    "} catch {",
    "  Write-Host ('[ERRO] ' + $_.Exception.Message) -ForegroundColor Red",
    "}",
    "Write-Host ''",
    "Read-Host 'Pronto. Pressione Enter para fechar esta janela' | Out-Null",
  ].join("\n");
}

/**
 * Comando que o launcher (sem admin) roda: pede o UAC e sai com 10.
 * Recusa no UAC sai com 1 (falhou), nunca com sucesso.
 */
export function comandoComUac(cmd, titulo) {
  const t = tituloSeguro(titulo);
  const codificado = codificarComando(scriptJanelaAdmin(cmd, titulo));
  return [
    `$__mestreArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', '${codificado}')`,
    "try {",
    "  Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $__mestreArgs -ErrorAction Stop | Out-Null",
    `  Write-Host 'Janela de administrador aberta (UAC) para: ${t}. O resultado aparece naquela janela.' -ForegroundColor Cyan`,
    `  exit ${CODIGO_SAIDA.ABERTO_COMO_ADMIN}`,
    "} catch {",
    "  Write-Host ('UAC recusado ou falhou: ' + $_.Exception.Message) -ForegroundColor Yellow",
    `  exit ${CODIGO_SAIDA.FALHOU}`,
    "}",
  ].join("\n");
}
