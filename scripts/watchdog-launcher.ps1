<#
.SYNOPSIS
  Watchdog do launcher do Mestre do PC (:7777).

.DESCRIPTION
  Probe leve em http://127.0.0.1:7777/ping. Se responder, termina.
  Se nao responder (morto ou pendurado):
    1) se a porta tiver dono node.exe, encerra o dono (nunca mata outros processos);
    2) dispara a tarefa agendada MestreDoPC_Admin_Launcher;
    3) re-sonda ate 60 s e registra a linha do resultado em logs\watchdog.log.
  Desenhado para rodar como tarefa agendada SYSTEM de 5 em 5 minutos.
  Uso manual (pwsh): pwsh -NoProfile -File scripts\watchdog-launcher.ps1
#>
param(
  [int] $ProbeSegundos = 10
)

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

$repoRoot = Split-Path -Parent $PSScriptRoot
$logFile = Join-Path $repoRoot 'logs\watchdog.log'
$Tarefa = 'MestreDoPC_Admin_Launcher'

function Write-Watchdog([string] $Resultado) {
  $linha = '{0} | {1}' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz'), $Resultado
  Write-Host $linha
  try { Add-Content -LiteralPath $logFile -Value $linha -Encoding utf8 } catch { }
}

# 1) Probe — vivo? nada a fazer.
$pingOk = $false
try { Invoke-RestMethod http://127.0.0.1:7777/ping -TimeoutSec $ProbeSegundos | Out-Null; $pingOk = $true } catch { }
if ($pingOk) { Write-Watchdog 'ok - launcher respondeu'; exit 0 }

# 2) Pendurado? Se a porta escuta e o dono e node.exe, encerra (a tarefa nao reergue sobre processo vivo).
$ouvinte = Get-NetTCPConnection -LocalPort 7777 -State Listen -ErrorAction SilentlyContinue
foreach ($c in $ouvinte) {
  $dono = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
  if ($dono -and $dono.ProcessName -eq 'node') {
    Stop-Process -Id $dono.Id -Force -ErrorAction SilentlyContinue
    Write-Watchdog ('node pendurado encerrado (PID {0})' -f $dono.Id)
  } elseif ($dono) {
    Write-Watchdog ('porta 7777 nao e node ({0} PID {1}); nao encerrei' -f $dono.ProcessName, $dono.Id)
  }
}
Start-Sleep -Seconds 2

# 3) Reanimar pela tarefa.
if (Get-ScheduledTask -TaskName $Tarefa -ErrorAction SilentlyContinue) {
  Start-ScheduledTask -TaskName $Tarefa
} else {
  Write-Watchdog 'Tarefa MestreDoPC_Admin_Launcher nao encontrada'
  exit 1
}

# 4) Confirmar em ate 60 s.
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 1
  try { $p = Invoke-RestMethod http://127.0.0.1:7777/ping -TimeoutSec 3; Write-Watchdog ('reanimado - PID ' + $p.pid); exit 0 } catch { }
}
Write-Watchdog 'FALHOU - launcher nao voltou em 60s'
exit 1
