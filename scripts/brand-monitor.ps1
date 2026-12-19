#!/usr/bin/env pwsh
# Wrapper do monitor de marca para a tarefa agendada.
# Roda uma execução, acrescenta o resultado em logs/brand-monitor.log e repassa o exit code.

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

$repoRoot = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $repoRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'brand-monitor.log'

# Rotação simples: mantém o log abaixo de ~1 MB.
if ((Test-Path -LiteralPath $log) -and (Get-Item -LiteralPath $log).Length -gt 1MB) {
  Move-Item -LiteralPath $log -Destination ($log + '.old') -Force -ErrorAction SilentlyContinue
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = Join-Path $env:ProgramFiles 'nodejs\node.exe' }
if (-not (Test-Path -LiteralPath $node)) {
  Add-Content -LiteralPath $log -Value ('[{0}] node não encontrado' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz')) -Encoding utf8
  exit 1
}

$script = Join-Path $PSScriptRoot 'brand-monitor.mjs'
$output = & $node $script run --quiet 2>&1
$code = $LASTEXITCODE
$line = '[{0}] exit={1} {2}' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz'), $code, (($output | Out-String).Trim() -replace '\r?\n', ' | ')
Add-Content -LiteralPath $log -Value $line -Encoding utf8
exit $code

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUEYZxdVjsgTXhLNNKDERweQyd
# MS+gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUMhLeHWWE8e8uPmlZzFsLOTjR6XwwDQYJKoZI
# hvcNAQEBBQAEggEAaLqKTgUZWgOw+R1iZC+BVOM1wypbq29VZ/n/DTa5EOSTW3kQ
# dl72bdvkO0IJVW8jifw915Re2EzAWxhLKPNQjclcf5kfLFsH/q6L0Uzb0xypZWUa
# KMknJV/Rd9UZP2x32lDVrVJUzaMTXyugCvEnHdR+ZcRbpsyjFS43Cu5xjrj9QAi0
# eM/PWqiscjT7ZDltV2N/Kg7PjXZO8HcnO7bzicOil8PeKqd9eRMNdsb7546WMWp2
# 2T8nAbnugqi22B0q5lvuv2y6QftU/RgLCoa0X9JghRzvXTsYicdra/CXEtIPbSJ+
# ghw/jTYriAcEU8L88PTJ2YuG9I3fIvUg3LO/rA==
# SIG # End signature block
