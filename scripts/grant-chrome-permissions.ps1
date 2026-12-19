# ================================================================
# Mestre do PC V10 - Conceder permissoes do Chrome para o app
# ================================================================
# Concede as permissoes que o app usa (clipboard, downloads
# automaticos, notificacoes e pop-ups) para http://127.0.0.1:7777,
# gravando direto no arquivo Preferences do Chrome.
#
# IMPORTANTE: rode com o Chrome FECHADO. O Chrome sobrescreve o
# arquivo Preferences ao sair, apagando as alteracoes.
#
# Uso:
#   pwsh -NoProfile -ExecutionPolicy Bypass -File .\grant-chrome-permissions.ps1
# ================================================================

param(
    [string]$SiteUrl = "http://127.0.0.1:7777",
    [string]$ChromeUserData = "$env:LOCALAPPDATA\Google\Chrome\User Data"
)

$ErrorActionPreference = "Stop"

# Permissoes que o app realmente usa (setting 1 = permitir).
# Camera, microfone e localizacao NAO sao usados pelo Mestre do PC,
# por isso nao sao concedidos.
$Permissions = [ordered]@{
    "clipboard"            = "Area de transferencia (copiar texto)"
    "automatic_downloads" = "Downloads automaticos (exportar historico)"
    "notifications"        = "Notificacoes (alertas de jobs)"
    "popups"               = "Pop-ups e redirecionamentos"
}

function Test-ChromeRunning {
    return [bool](Get-Process -Name "chrome" -ErrorAction SilentlyContinue)
}

function Grant-SitePermissions {
    param([string]$PrefsPath)

    if (-not (Test-Path $PrefsPath)) {
        Write-Warning "  Preferences nao encontrado: $PrefsPath"
        return
    }

    $raw = Get-Content -Path $PrefsPath -Raw
    if ([string]::IsNullOrWhiteSpace($raw)) {
        Write-Warning "  Preferences vazio: $PrefsPath"
        return
    }

    $prefs = $raw | ConvertFrom-Json -AsHashtable

    # Garante a estrutura profile.content_settings.exceptions
    if (-not $prefs.ContainsKey("profile")) { $prefs["profile"] = @{} }
    if (-not $prefs["profile"].ContainsKey("content_settings")) { $prefs["profile"]["content_settings"] = @{} }
    if (-not $prefs["profile"]["content_settings"].ContainsKey("exceptions")) { $prefs["profile"]["content_settings"]["exceptions"] = @{} }

    $exceptions = $prefs["profile"]["content_settings"]["exceptions"]
    $siteKey = "$SiteUrl,*"
    # WebKit timestamp (microssegundos desde 1601-01-01 UTC)
    $now = [string][long]([DateTime]::UtcNow.ToFileTime() / 10)

    foreach ($key in $Permissions.Keys) {
        if (-not $exceptions.ContainsKey($key)) { $exceptions[$key] = @{} }
        $exceptions[$key][$siteKey] = @{
            "last_modified" = $now
            "setting"       = 1
        }
        Write-Host "  [OK] $($Permissions[$key]) -> Permitir"
    }

    $json = $prefs | ConvertTo-Json -Depth 100 -Compress
    Set-Content -Path $PrefsPath -Value $json -Encoding UTF8 -NoNewline
}

# ================================================================
# Main
# ================================================================
Write-Host "Mestre do PC V10 - Concedendo permissoes do Chrome para $SiteUrl"
Write-Host ""

if (Test-ChromeRunning) {
    Write-Warning "O Chrome esta aberto. Feche o Chrome e rode o script novamente,"
    Write-Warning "pois ele sobrescreve o arquivo Preferences ao sair."
    exit 1
}

if (-not (Test-Path $ChromeUserData)) {
    Write-Warning "Pasta do Chrome nao encontrada: $ChromeUserData"
    exit 1
}

# Processa todos os perfis (Default, Profile 1, Profile 2, ...)
$profiles = Get-ChildItem -Path $ChromeUserData -Directory | Where-Object {
    $_.Name -eq "Default" -or $_.Name -like "Profile *"
}

if (-not $profiles) {
    Write-Warning "Nenhum perfil do Chrome encontrado em $ChromeUserData"
    exit 1
}

foreach ($profile in $profiles) {
    Write-Host "Perfil: $($profile.Name)"
    Grant-SitePermissions -PrefsPath (Join-Path $profile.FullName "Preferences")
}

Write-Host ""
Write-Host "Permissoes concedidas! Abra o Chrome e confira em:"
Write-Host "  chrome://settings/content/siteDetails?site=$([uri]::EscapeDataString($SiteUrl))"

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQULq4ZK315gpyMkUI5p3rMDLk9
# xjugggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUl3wlN1+k9ZvLPOgxxXn2UDd9GR4wDQYJKoZI
# hvcNAQEBBQAEggEAmtdrIDEnnPWokmbvkOMQngNSbJEo0ZfiquVB9VdzkPl4byH2
# LCvaoP8Nl3OXhM2p7r9RS9KsoSBhpVSJqegsBBKuHxkhChUri9wpeZK9iczc2UXc
# 8KcLAnSacsZ18/jl1/uUi8KmEhfPn1ed8ZvAPwUU+5UcZmd26yuFsNGGJhv2zbJQ
# otb+3wfEw4OCH9H+HGW3MAr8MJuHTWRRLi2yR9idfAWMjDlh6CDu7spG6y6co8sm
# QDVdRPhAylSplPApWSR0j3uCi3T/mstglNTbuObtKEjWR20ZiKa65MxW/lWGfKTC
# HVj+4cN2129yn73bMajCQ79KqSvbegC9cCWIow==
# SIG # End signature block
