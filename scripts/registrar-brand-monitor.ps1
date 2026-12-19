#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Registra (ou remove) a tarefa diária do monitor de marca.
.DESCRIPTION
  Cria a tarefa MestreDoPC_BrandMonitor no Agendador do Windows, rodando como
  SYSTEM com privilégio máximo, diariamente às 09:00 (horário local).
  O wrapper grava o resultado em logs\brand-monitor.log.
.EXAMPLE
  pwsh scripts/registrar-brand-monitor.ps1
  pwsh scripts/registrar-brand-monitor.ps1 -Horario 07:30
  pwsh scripts/registrar-brand-monitor.ps1 -Remover
#>
param(
  [switch]$Remover,
  [string]$Horario = '09:00'
)

$ErrorActionPreference = 'Stop'
$taskName = 'MestreDoPC_BrandMonitor'

if ($Remover) {
  & schtasks.exe /Delete /F /TN $taskName 2>&1 | Out-Null
  if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    throw "Não foi possível remover a tarefa $taskName."
  }
  Write-Host "✅ Tarefa $taskName removida." -ForegroundColor Green
  exit 0
}

if ($Horario -notmatch '^\d{2}:\d{2}$') { throw "Horário inválido: $Horario (use HH:mm)." }

$wrapper = Join-Path $PSScriptRoot 'brand-monitor.ps1'
if (-not (Test-Path -LiteralPath $wrapper)) { throw "Wrapper não encontrado: $wrapper" }

$action = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$wrapper`""
& schtasks.exe /Create /F /TN $taskName /TR $action /SC DAILY /ST $Horario /RU SYSTEM /RL HIGHEST 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw "schtasks falhou com exit $LASTEXITCODE." }

$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if (-not $task) { throw "schtasks criou mas a tarefa $taskName não apareceu." }

Write-Host "✅ Tarefa $taskName registrada para todos os dias às $Horario." -ForegroundColor Green
Write-Host "   Log: $(Join-Path (Split-Path -Parent $PSScriptRoot) 'logs\brand-monitor.log')" -ForegroundColor Cyan
Write-Host "   Rodar agora: Start-ScheduledTask -TaskName $taskName" -ForegroundColor Cyan
Write-Host "   Remover: pwsh scripts/registrar-brand-monitor.ps1 -Remover" -ForegroundColor Cyan

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUsIDBuDCTzQxAv06/g+mygByI
# ouOgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUMDHxrWULrjM6ffp4ZqSbtj3f49wwDQYJKoZI
# hvcNAQEBBQAEggEA02hHY4UGgDHqPolOGtk+GXyDSZELEB3/17x6xyzftUQODnKd
# Bt11Dx6khIQeWSCIe0tMxrQUgrQgPYWzShvH81zUC6DOWvm827NKg9kDCmDRsE0c
# YZoqPYMzQN9rar441oA33tUmNGh5rJfHnVmdsXH1g0JgrKoniVGZl/uV0sZAdBW5
# v7N7lE0LTHK5OILkeykKEBvNtsZ7mtfymgFS6FMzFK3eZmvltqidNmVxKOWJH+pN
# iL5JZOwFLzy7OZjyYDqntNfmAvFR0w7qWAVN146XqjJqg/7zEURlIks0tmfs9BN7
# OKKfnhWYMjL5c+qVvXZyyDGVcmYyEOSV0dq7OA==
# SIG # End signature block
