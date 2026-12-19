# ================================================================
# Mestre do PC V10 - Abrir em modo APP (janela, sem aba de browser)
# Chamado por abre-mestre.vbs (janela 0 => totalmente oculto).
# ================================================================
$ErrorActionPreference = "SilentlyContinue"

$InstallDir = Split-Path -Parent $PSScriptRoot
$PingUrl    = "http://127.0.0.1:7777/ping"
$AppUrl     = "http://127.0.0.1:7777/"
$TaskName   = "MestreDoPC_Admin_Launcher"
$LogFile    = Join-Path $InstallDir "logs\shortcut.log"

function Write-Log([string]$msg, [string]$level = "INFO") {
    $line = "[{0}] [{1}] {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $level, $msg
    try { Add-Content -Path $LogFile -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue } catch {}
}

function Test-Health {
    try {
        $r = Invoke-RestMethod -Uri $PingUrl -TimeoutSec 2 -ErrorAction Stop
        return ($r.status -eq "ok")
    } catch { return $false }
}

if (-not (Test-Health)) {
    Write-Log "Launcher offline. Disparando tarefa agendada '$TaskName'..."
    schtasks /Run /TN $TaskName | Out-Null
    $ok = $false
    for ($i = 0; $i -lt 25; $i++) {
        if (Test-Health) { $ok = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ok) {
        # Fallback: iniciar o launcher node diretamente, sem janela.
        Write-Log "Tarefa nao respondeu. Iniciando node launcher.js oculto (fallback)."
        Start-Process -FilePath "node" -ArgumentList "launcher.js" `
            -WorkingDirectory (Join-Path $InstallDir "v10") `
            -WindowStyle Hidden | Out-Null
        $ok = $false
        for ($i = 0; $i -lt 25; $i++) {
            if (Test-Health) { $ok = $true; break }
            Start-Sleep -Seconds 1
        }
    }
    if ($ok) { Write-Log "Launcher saudavel." -level "OK" } else { Write-Log "Launcher NAO subiu." -level "ERRO" }
}

# Janela de app: sem barra de endereco, sem abas, propria na barra de tarefas.
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "C:\Program Files\Google\Chrome\Application\chrome.exe" }
Start-Process -FilePath $edge -ArgumentList @("--app=$AppUrl", "--window-size=1280,900") | Out-Null
Write-Log "Janela app aberta via $edge." -level "OK"

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUENouisXGTOSUlb9pdmi0TKdq
# g2qgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUnLUAIqZVv5u2YaazO3XBinMHUpYwDQYJKoZI
# hvcNAQEBBQAEggEAFZq5/0wXbRbDC/Ir5mSmm1mpjZJtR61TYEtnFUqbUHPgTF/a
# bSgRCNlXT9i1wEj1U6VXVD/e9pjLbPxICxKaq09fHqP2fl/sUafA6+m1Vvf0zDYJ
# kqV5bWgdSy4vlIaR5OV95Wq4jhqZOIhhO7aiBwAqDQbuTiC6IQsnSPQC8gRTM2ta
# PuwDRAntCTDcPpBNOQY2MsHa1mNgAtPtdSgg8UDuYhhwRz15cfM1y8FeEJnGaxGs
# Bffv5JPyB8UN5c73Qa1H6jZ2JweEiXSnzf4uMCImz7Tuc/ryGRhF7GR1I3EeJxUo
# CIFzWliZEOoBf0xrfQyKVPbmlOjzKYG84fyc3A==
# SIG # End signature block
