<#
.SYNOPSIS
  (LEGADO) Registra a tarefa agendada MestreDoPC_Watchdog (SYSTEM, a cada 5 min).
.DESCRIPTION
  ATENÇÃO (2026-11-30): neste build, a tarefa registrada por este script entra em
  estado fantasma — registra, roda 1× manualmente e depois desaparece de
  Get-ScheduledTask/schtasks (Registry Tree órfão, engine ignora). O mecanismo de
  watchdog ATIVO é scripts\watchdog-loop.ps1 (Startup do usuário, sem admin).
  Mantido aqui para referência/deploy em builds onde o cmdlet funciona.
  Exige administrador (UAC). Estando vivo o launcher, registra e termina;
  com -Validar, se o launcher estiver morto na hora do registro, dispara a
  tarefa do watchdog na sequencia e espera o launcher voltar (teste real).
  Resultado em logs\watchdog-registro.log. Sem interacao; a janela fecha sozinha.
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\registrar-watchdog.ps1 -Validar
#>
param(
  [switch] $Validar
)

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }
$repoRoot = Split-Path -Parent $PSScriptRoot
$log = Join-Path $repoRoot 'logs\watchdog-registro.log'

function Registrar([string] $Msg) {
  try { Add-Content -LiteralPath $log -Value ((Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz') + ' | ' + $Msg) -Encoding utf8 } catch { }
}

function Test-Admin {
  ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

Set-Location $repoRoot
try {
  if (-not (Test-Admin)) { throw 'Sem privilegios de administrador (rode com UAC).' }

  $watchdogPs1 = Join-Path $PSScriptRoot 'watchdog-launcher.ps1'
  # schtasks /SC MINUTE roda indefinidamente por padrão; o cmdlet Register-ScheduledTask
  # deste build rejeita RepetitionDuration indefinida (erro de XML Duration > limite).
  $tr = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $watchdogPs1
  & schtasks.exe /Create /F /TN 'MestreDoPC_Watchdog' /TR $tr /SC MINUTE /MO 5 /RU SYSTEM /RL HIGHEST /ST 00:00 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw ('schtasks falhou com exit ' + $LASTEXITCODE) }
  $conferido = Get-ScheduledTask -TaskName 'MestreDoPC_Watchdog' -ErrorAction SilentlyContinue
  if (-not $conferido) { throw 'schtasks criou mas a tarefa nao apareceu no Get-ScheduledTask.' }
  Registrar ('tarefa MestreDoPC_Watchdog registrada e confirmada (estado ' + $conferido.State + ')')
} catch {
  Registrar ('ERRO: ' + $_.Exception.Message)
  exit 1
}

if ($Validar -and (Get-ScheduledTask -TaskName 'MestreDoPC_Watchdog' -ErrorAction SilentlyContinue)) {
  Start-ScheduledTask -TaskName 'MestreDoPC_Watchdog'
  Registrar 'teste real: watchdog disparado'
  for ($i = 0; $i -lt 80; $i++) {
    Start-Sleep -Seconds 1
    try { $p = Invoke-RestMethod http://127.0.0.1:7777/ping -TimeoutSec 3; Registrar ('teste OK - launcher de volta (PID ' + $p.pid + ')'); exit 0 } catch { }
  }
  Registrar 'teste FALHOU - launcher nao voltou em 80s'
  exit 1
}
exit 0
