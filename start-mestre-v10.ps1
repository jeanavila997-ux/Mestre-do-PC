# ================================================================
# Mestre do PC V10 - Ativador (atalho do Desktop) - redirecionador
# ================================================================
# Fluxo novo (sem console, janela app via Edge):
#   abre o v10\abre-mestre.vbs, que roda v10\abre-mestre.ps1 oculto.
# O antigo ativador completo (Ollama + launcher + browser) foi
# substituido: o bootstrap vivo hoje e v10\abre-mestre.ps1, que
# garante o launcher (tarefa agendada ou node oculto) e abre a
# janela em modo --app.
# ================================================================

$ErrorActionPreference = "SilentlyContinue"

$vbs = Join-Path $PSScriptRoot "v10\abre-mestre.vbs"
$wscript = Join-Path $env:WINDIR "System32\wscript.exe"

if (Test-Path $vbs) {
    Start-Process -FilePath $wscript -ArgumentList ('"' + $vbs + '"') -WindowStyle Hidden | Out-Null
    exit 0
}

# Fallback de compatibilidade: bootstrap legado se o vbs sumir.
Start-Process -FilePath (Join-Path $PSScriptRoot "v10\start-v10.bat") -WindowStyle Minimized | Out-Null
exit 1

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU9Tlme8TfcUT/Sp+zq1AtFD7I
# XVagggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUcB2tBjQt7UXSDffD+11tBgOokVkwDQYJKoZI
# hvcNAQEBBQAEggEADQrG/nYzZAohzHQ07d11UA5qEw+sSAHJxwn2qyHZBeHaV7Di
# A/C4Elz/mWjEj02TsPIl1s3bbK5MFqufoSVmEnhmpvxy1Espo6DkcOZAgY4qXRMa
# moG7HweUuz9hctdLX7/+c0q4ihQv9cGZZ/u4hJ+gzI4HIf4Brr2z9nq1Q3hZSElR
# DtWf7DrKSYRGBtggrGKDFPnBQeMkpH8Jwch8nWzeCP+o7OkPU9qybsHt9unWQLps
# iW9grkI97oLDimdjwhwklAb1uRIPmtKLIjQgXxaSPWIJlrLn9zp7iwHFwP2mW1vR
# BYZ4/Uvz4/tZP2fEGaHzhgbSx3Qg6Gjxepiqkw==
# SIG # End signature block
