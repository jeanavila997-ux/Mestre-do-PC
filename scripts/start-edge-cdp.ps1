#Requires -Version 7
<#
.SYNOPSIS
  Sobe Microsoft Edge com Chrome DevTools Protocol (CDP) só em loopback.

.DESCRIPTION
  Porta padrão 9222. Perfil isolado em %TEMP%\edge-cdp-profile para não
  misturar com o Edge do dia a dia. Analogia: abre a "porta dos fundos"
  da oficina para o agente entrar com crachá.

.EXAMPLE
  pwsh -File .\scripts\start-edge-cdp.ps1
  pwsh -File .\scripts\start-edge-cdp.ps1 -Port 9222 -Url https://learn.microsoft.com
#>
param(
  [int] $Port = 9222,
  [string] $Url = 'https://learn.microsoft.com/pt-br/microsoft-edge/devtools/landing/',
  [switch] $ProbeOnly
)

$ErrorActionPreference = 'Stop'
$endpoint = "http://127.0.0.1:$Port"

function Test-Cdp {
  try {
    $r = Invoke-RestMethod -Uri "$endpoint/json/version" -TimeoutSec 2
    return $r
  } catch {
    return $null
  }
}

$existing = Test-Cdp
if ($existing) {
  Write-Host "CDP ja ativo em $endpoint"
  $existing | ConvertTo-Json -Compress
  if ($ProbeOnly) { exit 0 }
  exit 0
}

if ($ProbeOnly) {
  Write-Error "CDP nao responde em $endpoint"
}

$candidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge Beta\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge Beta\Application\msedge.exe"
)
$edge = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) {
  Write-Error "msedge.exe nao encontrado."
}

$profile = Join-Path $env:TEMP 'edge-cdp-profile'
New-Item -ItemType Directory -Force -Path $profile | Out-Null

Write-Host "Iniciando Edge CDP..."
Write-Host "  exe: $edge"
Write-Host "  port: $Port (loopback)"
Write-Host "  profile: $profile"

Start-Process -FilePath $edge -ArgumentList @(
  "--remote-debugging-port=$Port",
  "--user-data-dir=$profile",
  "--no-first-run",
  "--no-default-browser-check",
  $Url
)

$ok = $false
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  $v = Test-Cdp
  if ($v) {
    Write-Host "OK CDP: $($v.Browser) · WebKit $($v.'WebKit-Version')"
    Write-Host "Endpoint: $endpoint"
    Write-Host "Defina CHROME_DEVTOOLS_CDP_URL=$endpoint ou use REA list_browser_targets."
    $ok = $true
    break
  }
}

if (-not $ok) {
  Write-Error "Edge iniciou mas CDP nao respondeu a tempo em $endpoint"
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUTagfbiVFfo4oBZ/3vPRGipbG
# eGOgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUg+mC+VBoVIZ1lMZ3Q9YcUPyFUZswDQYJKoZI
# hvcNAQEBBQAEggEAi1hb9/eay9yJGn/FxUXidjR4YYXp+0nDqXCQO+MT2ef61Q6V
# J4nR0INpjQZfumKGfg2i4YuWEpPJ7pnf3j2qRgqjiKfOVDh9IcVShqKBbCbuScuc
# EYfFM2GIXzcX3l4mi7NM3zWziaIaKNBjmtCDrK9fr1Onnz+pnfBMOLyrx9KCctKN
# 6+HesiAJYaLKe6J9BzQEFw70l37JhriekcI4T++GgXNm7DyWgN4ZY4gsGOiTQ+kU
# 70EX53MeKB7eXHFq8OmYtkv/7jJ1Cakkjt8ervne5NU0PCL3sFqM3/SA6OpMRd7Z
# dIH8X8/XyOwSWcnUtuTOr7a61Xs0LEJAM6RAvQ==
# SIG # End signature block
