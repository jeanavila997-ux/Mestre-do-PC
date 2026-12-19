#Requires -Version 7
<#
.SYNOPSIS
  Ações fixas do cliente OneDrive para a whitelist do Mestre do PC.

.EXAMPLE
  pwsh -NoProfile -File .\scripts\onedrive.ps1 -Action status
#>
param(
    [Parameter(Mandatory)]
    [ValidateSet('status', 'abrir', 'config', 'pasta', 'web', 'armazenamento', 'reiniciar')]
    [string]$Action
)

$ErrorActionPreference = 'Stop'

function Get-OneDriveExe {
    $candidatos = @(
        (Join-Path $env:ProgramFiles 'Microsoft OneDrive\OneDrive.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Microsoft OneDrive\OneDrive.exe'),
        (Join-Path $env:LOCALAPPDATA 'Microsoft\OneDrive\OneDrive.exe')
    )
    foreach ($caminho in $candidatos) {
        if ($caminho -and (Test-Path -LiteralPath $caminho)) {
            return $caminho
        }
    }
    throw 'OneDrive.exe não encontrado em Program Files nem em %LOCALAPPDATA%.'
}

function Get-OneDrivePasta {
    $pasta = Join-Path $env:USERPROFILE 'OneDrive'
    if (Test-Path -LiteralPath $pasta) {
        return $pasta
    }
    throw "Pasta do OneDrive não encontrada em $pasta"
}

function Get-OneDriveProcessos {
    @(Get-Process -Name 'OneDrive' -ErrorAction SilentlyContinue)
}

function Show-OneDriveStatus {
    $exe = Get-OneDriveExe
    $pasta = Get-OneDrivePasta
    $procs = Get-OneDriveProcessos
    Write-Host "Cliente : $exe"
    Write-Host ("Versao  : {0}" -f (Get-Item -LiteralPath $exe).VersionInfo.FileVersion)
    Write-Host "Pasta   : $pasta"
    if ($procs.Count -eq 0) {
        Write-Host 'Estado  : parado'
        return
    }
    Write-Host "Estado  : em execucao ($($procs.Count) processo(s))"
    foreach ($proc in $procs) {
        Write-Host ("          PID {0}" -f $proc.Id)
    }
}

function Start-OneDriveCliente {
    $exe = Get-OneDriveExe
    # Sem /background o processo abre o Explorador e o sincronizador nao sobe.
    Start-Process -FilePath $exe -ArgumentList '/background'
    Write-Host 'OneDrive iniciado em segundo plano.'
}

function Open-OneDriveConfig {
    $exe = Get-OneDriveExe
    # /settings nao esta na lista oficial. Se a janela nao aparecer, use o icone da bandeja.
    Start-Process -FilePath $exe -ArgumentList '/settings'
    Write-Host 'Pedido de configuracoes enviado ao cliente.'
}

function Open-OneDrivePasta {
    $pasta = Get-OneDrivePasta
    Start-Process -FilePath explorer.exe -ArgumentList $pasta
    Write-Host "Pasta aberta: $pasta"
}

function Open-OneDriveWeb {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Url
    )
    Start-Process $Url
    Write-Host "Aberto: $Url"
}

function Restart-OneDriveCliente {
    $exe = Get-OneDriveExe
    $vivos = Get-OneDriveProcessos
    if ($vivos.Count -eq 0) {
        Write-Host 'O cliente ja estava parado.'
    }
    else {
        Write-Host 'Encerrando o cliente com /shutdown...'
        $encerrar = Start-Process -FilePath $exe -ArgumentList '/shutdown' -PassThru
        if ($encerrar) {
            $null = $encerrar.WaitForExit(15000)
        }
        $limite = (Get-Date).AddSeconds(20)
        do {
            Start-Sleep -Milliseconds 400
            $vivos = Get-OneDriveProcessos
        } while ($vivos.Count -gt 0 -and (Get-Date) -lt $limite)

        if ($vivos.Count -gt 0) {
            Write-Host 'Ainda em execucao. Forcando o encerramento de OneDrive.exe...'
            $vivos | Stop-Process -Force
            Start-Sleep -Seconds 1
        }
    }
    Start-OneDriveCliente
}

switch ($Action) {
    'status' { Show-OneDriveStatus }
    'abrir' { Start-OneDriveCliente }
    'config' { Open-OneDriveConfig }
    'pasta' { Open-OneDrivePasta }
    'web' { Open-OneDriveWeb -Url 'https://onedrive.live.com' }
    'armazenamento' { Open-OneDriveWeb -Url 'https://onedrive.live.com/?v=managestorage' }
    'reiniciar' { Restart-OneDriveCliente }
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUrcTFsOC/jRiXXaM6ShRDg8G5
# G1GgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU9Dc+sDR6Xc4I6EhF6D4OHV98WgEwDQYJKoZI
# hvcNAQEBBQAEggEAtY+Be2eT2WTVj5ltHhr5toPddg7zyNnYOmy6cKZ1wPBth/6w
# NKf4yZb2LyBxpVnfPj9dI8MoFwXrHg+Sb5Z/gasd6VCwZRWv4VOAbBrDNy96DGEz
# VMpqn1GX7l23u1MRVFKTJByjr4KDMWEZ/Trkmw/kHueJOc6jONWO36BDP9ZgWjUW
# W+4NRSgZqzxl/b5xIAJkFnLREbdyGou17bBBZ4vckZj1oyi27zzG02lGSHD7lq5p
# cGS+pikIi75zpSHkbmj51cQRMHk5+SRsTncuqR/5K0fJNomI57hIOdG4vlFOFKBQ
# TmzM4aksuwxrRgA66Yn6tFjDN/YLLd/7BvVW7Q==
# SIG # End signature block
