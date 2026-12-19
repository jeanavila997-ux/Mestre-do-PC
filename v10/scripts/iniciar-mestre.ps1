# ============================================================
#  Mestre do PC - Inicializador robusto (PowerShell)
#  Isola PS 5.1 e PS 7, permite segundo plano
# ============================================================
#  Uso:
#    .\iniciar-mestre.ps1              - Inicia launcher Node em segundo plano
#    .\iniciar-mestre.ps1 -Elevado      - Inicia launcher PowerShell elevado
#    .\iniciar-mestre.ps1 -Foreground   - Inicia launcher Node em primeiro plano
#    .\iniciar-mestre.ps1 -Stop         - Para o launcher em execucao
#    .\iniciar-mestre.ps1 -Status       - Verifica se o launcher esta ativo

[CmdletBinding()]
param(
    [switch]$Elevado,
    [switch]$Foreground,
    [switch]$Stop,
    [switch]$Status
)

$ErrorActionPreference = 'Stop'

# --- Isolamento de PSModulePath -----------------------------------------------
# Garante que PS 5.1 só veja modulos do PS 5.1, mesmo se invocado de uma
# sessao do PS 7 que poluiu a variavel de ambiente.
$env:PSModulePath = @(
    "$env:USERPROFILE\OneDrive\Documents\WindowsPowerShell\Modules",
    "$env:ProgramFiles\WindowsPowerShell\Modules",
    "$env:SystemRoot\system32\WindowsPowerShell\v1.0\Modules"
) -join ';'

# --- Constantes ---------------------------------------------------------------
$ProjectDir = if ($env:MESTRE_PROJETO_PATH) {
    $env:MESTRE_PROJETO_PATH
} else {
    (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
}
$NodeLauncher = Join-Path $ProjectDir 'v10\launcher.js'
$PsLauncher = Join-Path $ProjectDir 'MestreDoPC-Launcher.ps1'
$BaseUrl = 'http://127.0.0.1:7777'

# --- Helper: verificar se o launcher esta ativo ------------------------------
function Test-LauncherAtivo {
    try {
        $resp = Invoke-WebRequest -Uri "$BaseUrl/status" -UseBasicParsing -TimeoutSec 3
        return ($resp.StatusCode -eq 200)
    } catch {
        return $false
    }
}

# --- Helper: obter PID do launcher Node --------------------------------------
function Get-LauncherPid {
    $nodePath = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $nodePath) { return $null }
    $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match 'launcher\.js' }
    if ($procs) { return $procs.ProcessId | Select-Object -First 1 }
    return $null
}

# --- Modo -Stop ---------------------------------------------------------------
if ($Stop) {
    $pid_ = Get-LauncherPid
    if ($pid_) {
        Stop-Process -Id $pid_ -Force -ErrorAction SilentlyContinue
        Write-Host "[OK] Launcher Node (PID $pid_) finalizado." -ForegroundColor Green
    } else {
        Write-Host "[INFO] Nenhum launcher Node encontrado em execucao." -ForegroundColor Yellow
    }
    return
}

# --- Modo -Status -------------------------------------------------------------
if ($Status) {
    if (Test-LauncherAtivo) {
        $pid_ = Get-LauncherPid
        Write-Host "[OK] Launcher ativo em $BaseUrl (PID: $pid_)" -ForegroundColor Green
    } else {
        Write-Host "[INFO] Launcher nao esta respondendo em $BaseUrl" -ForegroundColor Yellow
    }
    return
}

# --- Modo -Elevado: launcher PowerShell --------------------------------------
if ($Elevado) {
    if (Test-LauncherAtivo) {
        Write-Host "[INFO] Launcher ja esta ativo em $BaseUrl" -ForegroundColor Yellow
        Start-Process $BaseUrl
        return
    }

    Write-Host "[INFO] Iniciando launcher PowerShell elevado..." -ForegroundColor Cyan
    $psExe = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    Start-Process $psExe -Verb RunAs -ArgumentList @(
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-WindowStyle', 'Hidden',
        '-File', "`"$PsLauncher`""
    )
    Start-Sleep -Seconds 4
    if (Test-LauncherAtivo) {
        Write-Host "[OK] Launcher PowerShell elevado ativo em $BaseUrl" -ForegroundColor Green
        Start-Process $BaseUrl
    } else {
        Write-Warning "Nao foi possivel confirmar o launcher elevado."
        Start-Process $BaseUrl
    }
    return
}

# --- Modo padrao: launcher Node em segundo plano ------------------------------
if (Test-LauncherAtivo) {
    Write-Host "[INFO] Launcher ja esta ativo em $BaseUrl" -ForegroundColor Yellow
    Start-Process $BaseUrl
    return
}

$nodeExe = (Get-Command node -ErrorAction Stop).Source

if ($Foreground) {
    Write-Host "[INFO] Iniciando launcher Node em primeiro plano..." -ForegroundColor Cyan
    Write-Host "[INFO] Pressione Ctrl+C para parar." -ForegroundColor DarkGray
    & $nodeExe $NodeLauncher
    return
}

Write-Host "[INFO] Iniciando launcher Node em segundo plano..." -ForegroundColor Cyan

$job = Start-Job -ScriptBlock {
    param($Node, $Path)
    & $Node $Path
} -ArgumentList $nodeExe, $NodeLauncher

Start-Sleep -Seconds 3

if (Test-LauncherAtivo) {
    $jobId = $job.Id
    Write-Host "[OK] Launcher Node ativo em $BaseUrl (Job ID: $jobId)" -ForegroundColor Green
    Write-Host "[INFO] Para parar: .\iniciar-mestre.ps1 -Stop" -ForegroundColor DarkGray
    Start-Process $BaseUrl
} else {
    Write-Warning "Launcher iniciado mas ainda nao responde. Aguardando..."
    Start-Sleep -Seconds 2
    Start-Process $BaseUrl
}
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUi7T9b3tJGB7TEC9Z3OShf0br
# OrCgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUV5P6E+YGnWYgIL8F0np+jNOQdbUwDQYJKoZI
# hvcNAQEBBQAEggEAoO8yfpjHiXPPocUDCoaMdzX96blrBS/xEmTvf5ieqVkLklan
# lsTLzsdbzzDSiiCrBnoQa/gaZFS3Q8UpeNEIRUPOYSl/nCu+Q0MWGyHjv9gtg2cb
# Nmy6xXrzYHnGfr+MEi5hn/Xlu76YXa0ylnjaV59h0oBbGDL7jrC58U4DyQCKlJ5V
# 64LV9oIClLx4o+6vA8b4/iXZ4PX52wduPlE+sQFcIID+5a99RlCUExZiSlt1zafE
# j7GVPTPawEaCYi2a68TuFWYTl5Tf2f+iLilS/qNOE03bXZeNeGembg/UD7nn0RpE
# gAqyzdpRFJ/tcWIZs6beBabgjn1PbEuOP8R+Kw==
# SIG # End signature block
