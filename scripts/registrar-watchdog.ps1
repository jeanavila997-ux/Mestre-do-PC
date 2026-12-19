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

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU+ayj5iz+Mg0w7H+gJDGeTtYv
# 1hygggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
# AQsFADAzMQ0wCwYDVQQKDARKZWFuMSIwIAYDVQQDDBlNZXN0cmUgZG8gUEMgQ29k
# ZSBTaWduaW5nMB4XDTI2MTIxOTEwMDEyNVoXDTMxMTIxOTEwMTEyNVowMzENMAsG
# A1UECgwESmVhbjEiMCAGA1UEAwwZTWVzdHJlIGRvIFBDIENvZGUgU2lnbmluZzCC
# ASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBANYFzqi4RNO/UcohTiCL29+t
# WaS4TMR4L7KFPD7NB8dCojoX2Sst/641Sy4lr9j+IYDyQZF+aXna0D5AyQYzH1mx
# cu3r8b5+U9kzi+9yABBiwliMqoUeCkPdQgsumwjj6/nxjtpa5U6e9+1Rf8WazmsB
# Q9GnXFT6imJODpVPEckUNKG+pJOV4FFuRQyy1jRPRLnaMW0SjXB5//tReTZphcsW
# 8Uq/lQeqPeCE2imih8RSV7U/qauVi7v5671coHC+POOH4e/0XXtAzH+kd4I/FOPi
# bd3h4iCvPSG+jp55bnai0qbyVnyPmtE+hdHr/zcWVlfosWmiXJ6FRY3Jrd+5IwEC
# AwEAAaNGMEQwDgYDVR0PAQH/BAQDAgeAMBMGA1UdJQQMMAoGCCsGAQUFBwMDMB0G
# A1UdDgQWBBTz2jGN2DQJiPrmYRwv0sy7DxdwPTANBgkqhkiG9w0BAQsFAAOCAQEA
# FvCCGeE1aSnXeiWIF0YyTZkHkq89NywsumM27It9BPEz5lHjaUkxh5TX2N3JM9TA
# BaDTIXh16iy48wVHUg11VF+HeWvU0+vh98lBdO/udMFRj6xO91ILMmnjHEJcZnm/
# PFInooaLlPSFt2cZiwTIgZ+pBjlzxfmZYFth7ypUbRj6IhZ6NQ9hk4VGVV9M0/T5
# rY3KczzLwpUx+7haCeWSB9HkvpkQ/juZc0NnoNPpR0IthMctOPlxhDdyquqG0Js2
# wjfcj8jJKBtx4uN2RayUGgNiXc5vIOUfwuNblM0lzea5WH6ORaTCj1Io5/wyOCZz
# Zu0nPFwfaoHN53XaYUz22DGCAegwggHkAgEBMEcwMzENMAsGA1UECgwESmVhbjEi
# MCAGA1UEAwwZTWVzdHJlIGRvIFBDIENvZGUgU2lnbmluZwIQHxpG7WSDvp5GQZR6
# fj3RijAJBgUrDgMCGgUAoHgwGAYKKwYBBAGCNwIBDDEKMAigAoAAoQKAADAZBgkq
# hkiG9w0BCQMxDAYKKwYBBAGCNwIBBDAcBgorBgEEAYI3AgELMQ4wDAYKKwYBBAGC
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUId9ygbQ3NrV9tgquporW3H2qNU0wDQYJKoZI
# hvcNAQEBBQAEggEApcEGgWqUHjxD+k8NcSnZ0p18O3r56HvEPPWujeIgqbUkzOkU
# 7uuanmCUvkwAij9o/5BjFsroGoPvCHbSbUE7invMwyBE1myeAi8HeIHeMINl5y5m
# r314fBVib9Y0yMr7l/sstTbxh1DBNL6qVn0BK2F0pZrWh8wGNtQgr5the6LfDru6
# e8Zug0jHTXPfS+tDSlBICE+NlyTCbsVfqv9NUL3sA8vBEx3EyJh9JOuAr4COExbo
# tBMhDuD1QA+nMZSorjtwoGqnU5zjvCSz6rmK0bnPjGdDTVcV2XNjSBQJWnchiuPP
# pH3JRiJwWjIeoABU4DapYc9QbhgSJx27y4IHcQ==
# SIG # End signature block
