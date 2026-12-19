#Requires -Version 7
<#
.SYNOPSIS
  Prepara a instalação unpacked da extensão Mestre do PC no Edge/Chrome.

.DESCRIPTION
  O Windows não deixa um script instalar extensão unpacked em silêncio
  (política de loja). Este script copia o caminho, abre as páginas de
  extensões e mostra o passo a passo.
#>
$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot
Set-Clipboard -Value $dir
Start-Process $dir

$edge = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"

if ($edge) { Start-Process -FilePath $edge -ArgumentList 'edge://extensions' }
if (Test-Path $chrome) { Start-Process -FilePath $chrome -ArgumentList 'chrome://extensions' }

Write-Host ""
Write-Host "Caminho copiado:" -ForegroundColor Cyan
Write-Host $dir
Write-Host ""
Write-Host "1. Ative 'Modo do desenvolvedor'"
Write-Host "2. Clique em 'Carregar sem compactação'"
Write-Host "3. Cole o caminho da pasta (Ctrl+V)"
Write-Host "4. O ID sera sempre akdcecciainogmcpknhdfhnlhobbinbc (fixado pelo 'key' do manifest)"
Write-Host "5. No launcher NAO precisa configurar origem: esse ID ja entra na allowlist automatica"
Write-Host "6. Na extensao: Configuracoes -> cole o token do painel (card 'Extensao do Navegador')"
Write-Host "   Firefox: adicione moz-extension://<uuid> em v10\data\extension-origins.json"
Write-Host ""
Write-Host "ZIP pronto para enviar: dist\mestre-do-pc-extension-chrome-v*.zip"

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUhtigUUS3Rxv6O2aBqfeF1upH
# qgCgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUsiD0iZXfGW852xzTCVsTiFXR3iowDQYJKoZI
# hvcNAQEBBQAEggEASFkb6wnKrYXIEGbVKpelRvSSAIW32BdPhLYttS5n9wUr6ji2
# hNPC/mVR/H/el0jq9JjIeYnIPgYi4MBTyGXquH4uja07xXn07EUzKJ3P8GrFBAdJ
# fxOPaN1icjDmhn4Tg30LBmypVrt0IfHSDaXyu5r5fNpIqY9h2d4//K1qeBVmrHOR
# IZt3zOGHWjYfNFIgx2o5I97xfLGKOKT99b7hP4+xTqSyjvcOOSQMFHopBlRC/Vfh
# K+il6WLkk1yy8hOfWyvFAgj1XmmS3nef+E8661s+U3gopy4tDE3rgOAlbSW8E4q2
# Y1Bb+Xo3PoHTK/V7teH34Bj18JFsUNuwQU0DgQ==
# SIG # End signature block
