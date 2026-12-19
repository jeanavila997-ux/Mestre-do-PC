# Limpeza conservadora de logs antigos do Windows
# Operação: limpar_arquivos_de_log_do_windows

$ErrorActionPreference = 'Stop'
$logRoot = 'C:\Windows\Logs'
$limite = (Get-Date).AddDays(-30)
$extensoesPermitidas = @('.log', '.etl', '.cab')

Write-Host "🔵 Procurando logs do Windows com mais de 30 dias..." -ForegroundColor Cyan

if (-not (Test-Path -LiteralPath $logRoot -PathType Container)) {
    Write-Host "ℹ️ Diretório de logs não encontrado: $logRoot" -ForegroundColor Yellow
    exit 0
}

# Seleciona somente arquivos antigos de extensões conhecidas; diretórios nunca são removidos.
$arquivosAlvo = @(
    Get-ChildItem -LiteralPath $logRoot -Recurse -File -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -lt $limite -and $_.Extension -in $extensoesPermitidas }
)
$bytesAlvo = ($arquivosAlvo | Measure-Object -Property Length -Sum).Sum
if ($null -eq $bytesAlvo) { $bytesAlvo = 0 }

Write-Host "📊 Arquivos elegíveis: $($arquivosAlvo.Count) ($([math]::Round($bytesAlvo / 1GB, 2)) GB)"

$removidos = 0
$bytesLiberados = 0
$falhas = 0
foreach ($arquivo in $arquivosAlvo) {
    try {
        $tamanho = $arquivo.Length
        Remove-Item -LiteralPath $arquivo.FullName -ErrorAction Stop
        $removidos++
        $bytesLiberados += $tamanho
    } catch {
        $falhas++
    }
}

Write-Host "✅ Arquivos removidos: $removidos" -ForegroundColor Green
if ($falhas -gt 0) {
    Write-Host "⚠️ Arquivos não removidos (em uso ou sem permissão): $falhas" -ForegroundColor Yellow
}
Write-Host "📊 Total liberado: $([math]::Round($bytesLiberados / 1GB, 2)) GB" -ForegroundColor Green
Write-Host "⏱️  Conclusão: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" -ForegroundColor Gray

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUK6pisknF9mzWArBlLIyliuZi
# I7ugggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUzggCFMLOk57wvuBFmGWpQmiWegEwDQYJKoZI
# hvcNAQEBBQAEggEALNAf03TpcyOk/sxJLsqjV3gcnXkiO2E162lRj/siC4t1ZD4M
# VutnNX8mpJqjYdwvp/D9QYnKYizf9Z9bmhUud56EhkWuQkgIZR91Uy2IBtgxQy0V
# 3810mryUvmG7hWMy6saKlUWGhefD9acnZ/7U+Q3sbTjGPb/ItlHHhPd2Q8zthBv2
# uDDyX7lDjMKFn0DGHDksIvYVsYfrE7kVD/Qm8a8RGJFmbQz2WZ+SDEtomz1p31KO
# rw0Zj7+d5eVMqJZYiMhg6orZeXAIxGuxRHwCrDMM5bXdnfEXAZfFNdhDuCE4hp75
# HilAdUw7++hrN6f+o4A4vlVBh6NbqMAQcAynWQ==
# SIG # End signature block
