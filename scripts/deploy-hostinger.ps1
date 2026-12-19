param (
    [string]$TargetFolder = "~/public_html/"
)

$ErrorActionPreference = "Stop"

$RemoteUser = "u786088869"
$RemoteHost = "82.112.247.163"
$RemotePort = "65002"

$DistPath = Join-Path $PSScriptRoot "..\dist"
$SitePath = Join-Path $DistPath "site"

# Caminho de destino remoto: raiz de public_html por padrão
$DefaultTargetFolder = "~/public_html/"
$TargetFolder = if ($TargetFolder -eq "~/public_html/") { $DefaultTargetFolder } else { $TargetFolder }

Write-Host "===================================================" -ForegroundColor Cyan
Write-Host "  MESTRE DO PC - DEPLOY PARA HOSPEDAGEM HOSTINGER" -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "📦 Gerando e atualizando pacote do cliente e site..." -ForegroundColor Yellow

& node (Join-Path $PSScriptRoot "build-package.cjs")
if ($LASTEXITCODE -ne 0) {
    Write-Error "Falha ao gerar o pacote (codigo $LASTEXITCODE). Deploy cancelado."
    exit 1
}

if (-not (Test-Path $SitePath)) {
    Write-Host "❌ Erro: Pasta $SitePath não encontrada." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Preparando envio dos arquivos do site e pacote para a Hostinger:" -ForegroundColor Yellow
Write-Host " 🌐 Origem: $SitePath"
Write-Host " 🎯 Destino: ${RemoteUser}@${RemoteHost}:${TargetFolder}" -ForegroundColor Yellow
Write-Host " 🔗 Site: https://vitrinedeapps.cloud" -ForegroundColor Cyan
Write-Host ""
Write-Host "Iniciando transferência segura (via SCP)..." -ForegroundColor Green
Write-Host "Se você não configurou chave SSH sem senha, digite a sua senha SSH quando solicitado." -ForegroundColor DarkGray
Write-Host ""

# Enviar o CONTEUDO de dist/site, usando caminhos nativos aceitos pelo scp do Windows.
$SitePathResolved = (Resolve-Path $SitePath).Path
$SourcePaths = @(Get-ChildItem -LiteralPath $SitePathResolved -Force | ForEach-Object { $_.FullName })
if ($SourcePaths.Count -eq 0) {
    Write-Error "Nenhum arquivo encontrado para deploy em $SitePathResolved."
    exit 1
}
$Destination = "${RemoteUser}@${RemoteHost}:$TargetFolder"
$ScpArgs = @("-P", $RemotePort, "-r") + $SourcePaths + @($Destination)
Write-Host "Deploying from: $SitePathResolved" -ForegroundColor DarkGray
& scp @ScpArgs

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "===================================================" -ForegroundColor Green
    Write-Host "✅ Deploy concluído com sucesso no site vitrinedeapps.cloud!" -ForegroundColor Green
    Write-Host "===================================================" -ForegroundColor Green
    Write-Host "Acesse: https://vitrinedeapps.cloud" -ForegroundColor Cyan
} else {
    Write-Host ""
    Write-Host "===================================================" -ForegroundColor Red
    Write-Host "❌ Erro durante o deploy. Verifique a conexão e as credenciais SSH." -ForegroundColor Red
    Write-Host "===================================================" -ForegroundColor Red
    exit 1
}

# pause

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUW+tOs7obKvuAja7gduNE3AhS
# ezygggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUZqdD1Chl0+nYvwHXCnVXRusMLQEwDQYJKoZI
# hvcNAQEBBQAEggEAuLkJj6NWy6LlF8koVfXUanEqVWtMX5MHvTN8dJZ3M0AuOoGr
# Z38Mj+/PvYAbHbx2HUAJe6RSD+J6x5MxQKPKk8sUEYvULM0ERWn+xptDaURtkU7a
# wRnYj5waV7q/PN+aSNNXZf2wK80ZxEulWcOtTzlvVcWYPcoGulbq7fcR4DGLEt8E
# svbO9n/fGnzuwrj2WMqzbpubSYimalbccD6VOYkVL/MHdhfCnY5cIb4bfqU9OhM4
# NSXK+qIVpSPRQ48l+Z2wIf8/6EoaiXQ0ZOUzYB5s+TRSeEAxxML96d1XyB7pFHYq
# MYxN5SYZXa+suAmlt145ZIK3m3i7MWgBvC0bNQ==
# SIG # End signature block
