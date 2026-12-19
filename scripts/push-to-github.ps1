# Script para push das alterações para o GitHub
# Requer credenciais do GitHub configuradas

Write-Host "🚀 Enviando alterações para o GitHub..." -ForegroundColor Cyan
Write-Host ""

Set-Location $PSScriptRoot
$branch = (git branch --show-current 2>$null)
if (-not $branch) { $branch = "main" }

# Verifica status
Write-Host "📊 Status do repositório:" -ForegroundColor Yellow
git status --short

Write-Host ""
Write-Host "📝 Últimos commits:" -ForegroundColor Yellow
git log --oneline -3

Write-Host ""
Write-Host "🌐 Remote configured:" -ForegroundColor Yellow
git remote -v

Write-Host ""
Write-Host "⚠️  IMPORTANTE: Para enviar ao GitHub, você precisa:" -ForegroundColor Yellow
Write-Host "   1. Ter credenciais do GitHub configuradas" -ForegroundColor White
Write-Host "   2. Ou usar um Personal Access Token" -ForegroundColor White
Write-Host ""
Write-Host "📋 Comando para executar manualmente:" -ForegroundColor Cyan
Write-Host "   git push -u origin $branch" -ForegroundColor White
Write-Host ""
Write-Host "🔑 Se não tiver credenciais configuradas:" -ForegroundColor Cyan
Write-Host "   1. Acesse: https://github.com/settings/tokens" -ForegroundColor White
Write-Host "   2. Crie um token com permissão 'repo'" -ForegroundColor White
Write-Host "   3. Use: git push https://SEU_TOKEN@github.com/jeanavila997-ux/Mestre-do-PC-V10.git $branch" -ForegroundColor White
Write-Host ""

# Tenta fazer o push
$response = Read-Host "Deseja tentar o push agora? (s/n)"
if ($response -eq 's' -or $response -eq 'S') {
    try {
        Write-Host "🔄 Executando git push..." -ForegroundColor Green
        git push -u origin $branch
        
        if ($LASTEXITCODE -eq 0) {
            Write-Host ""
            Write-Host "✅ Push realizado com sucesso!" -ForegroundColor Green
            Write-Host ""
            Write-Host "🔗 Veja seu código em:" -ForegroundColor Cyan
            Write-Host "   https://github.com/jeanavila997-ux/Mestre-do-PC-V10/tree/$branch" -ForegroundColor White
        } else {
            Write-Host ""
            Write-Host "❌ Falha no push. Verifique suas credenciais." -ForegroundColor Red
            Write-Host ""
            Write-Host "💡 Dica: Configure um Personal Access Token em:" -ForegroundColor Yellow
            Write-Host "   https://github.com/settings/tokens" -ForegroundColor White
        }
    } catch {
        Write-Host ""
        Write-Host "❌ Erro: $_" -ForegroundColor Red
    }
} else {
    Write-Host "⏭️  Push cancelado. Execute manualmente quando estiver pronto." -ForegroundColor Yellow
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUV6pmTpuzHTI4JPc//pn5hhIC
# zICgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUcnE9X2C4UJwbZ2cdDPwHl6wSfDUwDQYJKoZI
# hvcNAQEBBQAEggEA0br1j94fVtiV27130zB6eR8fft0iABbpnB81P0OyjU4oviD3
# HbbzsP5/tFu7IJiFSRZNHGn1mKXsqKRQ6EI9nL2CIfH/bbeKIko6/dAIotIYzw7V
# JhYUZtunrDvyfX1pnkk0varQ4PXkUp/9uJQ2QIn78WaWTSMHDPgT3Fe5+ZVjIOuJ
# ihmET1YF3SkVELpexKyVpwXgmsyTvUZ9WYF9SnB5m/y6SL8UnlQ/QgP7jjOpqRZS
# a0uEh7mzPCX9WTqV2H52QGpwGT1C+9j4WISN+txgBebZ7HLGYuy/uR/WGGTjYc+J
# iIlycvlgwULP0EgsjqFbHIaYG3Iu8HWS1LboAg==
# SIG # End signature block
