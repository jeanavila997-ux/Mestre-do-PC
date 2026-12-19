# Script para push com token do GitHub
# Defina o token antes de rodar: $env:GITHUB_TOKEN = "seu_token_aqui"
$token = $env:GITHUB_TOKEN
if (-not $token) {
    Write-Host "❌ Defina a variável de ambiente GITHUB_TOKEN antes de rodar este script." -ForegroundColor Red
    Write-Host "   Exemplo: `$env:GITHUB_TOKEN = 'ghp_...'" -ForegroundColor Yellow
    exit 1
}
$repoUrl = "https://jeanavila997-ux:$token@github.com/jeanavila997-ux/Mestre-do-PC-V10.git"
$branch = "feat/chat-redesign-aplicado"

Write-Host "🚀 Enviando para GitHub..." -ForegroundColor Cyan
Write-Host "Branch: $branch" -ForegroundColor Yellow
Write-Host ""

# Configura remote com token
git remote set-url origin $repoUrl

# Faz o push
git push -u origin $branch

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "✅ SUCESSO! Código enviado para:" -ForegroundColor Green
    Write-Host "   https://github.com/jeanavila997-ux/Mestre-do-PC-V10/tree/$branch" -ForegroundColor Cyan
} else {
    Write-Host ""
    Write-Host "❌ Falha no push." -ForegroundColor Red
    Write-Host ""
    Write-Host "Possíveis causas:" -ForegroundColor Yellow
    Write-Host "   1. Token inválido ou expirado" -ForegroundColor White
    Write-Host "   2. Token sem permissão 'repo'" -ForegroundColor White
    Write-Host "   3. Nome de usuário incorreto" -ForegroundColor White
    Write-Host ""
    Write-Host "💡 Solução:" -ForegroundColor Cyan
    Write-Host "   1. Acesse: https://github.com/settings/tokens" -ForegroundColor White
    Write-Host "   2. Gere um NOVO token com permissão 'repo'" -ForegroundColor White
    Write-Host "   3. Substitua o token neste script" -ForegroundColor White
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUB3VHwFABosdWqZpDxO+23hCV
# /rKgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUbaenMYI6znOmHXyC2uXUiNT72v4wDQYJKoZI
# hvcNAQEBBQAEggEAzJDKeIPZXIC9prnSvYsd8yk/ywNaFN6vgQuKDM0TSka7lNlZ
# nYUuQ3n4306vEeOH96x1AsIiEjEd/FMw/j6DBvQhInBkmdKlNGX3unZuD7yxh3mi
# XWeAOrjotjAijvH9T7dqR3FRmLr/nYskQERa3q8kR2hGzGqC6I5jyb0S+9SHNZvb
# KlZegH9jnN6KygvD4zPDJwDNoFVjJNmT+L5QfL2zRcZghBpCTHJ43GlIPE2rcyZx
# TZ5nC8HbGSThYvQRRFCqnsUIQ4PmMGeBR3svCKOozig+doVMQy3s6l1zJQRmGlsJ
# vPyT4pQbhXPcKNrM0qe10ZNfuxklZ+olMdcXhQ==
# SIG # End signature block
