# ================================================================
# Mestre do PC V10/V11 - Desinstalador
# ================================================================
# Remove tarefa agendada, entrada MCP do Claude Desktop, atalhos e
# arquivos de runtime (PID). NAO apaga o diretorio de instalacao.
# ================================================================

param(
    [string] $InstallDir = $PSScriptRoot,
    [switch] $KeepMcpConfig,
    [switch] $Quiet
)

$ErrorActionPreference = "Continue"

function Write-Step { param([string] $m) if (-not $Quiet) { Write-Host "[UNINSTALL] $m" -ForegroundColor Cyan } }
function Write-Ok   { param([string] $m) if (-not $Quiet) { Write-Host "[ OK ] $m" -ForegroundColor Green } }
function Write-Warn2{ param([string] $m) if (-not $Quiet) { Write-Host "[WARN] $m" -ForegroundColor Yellow } }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Warn2 "Reiniciando como Administrador..."
    $psExe = Join-Path $env:WINDIR "System32\WindowsPowerShell\v1.0\powershell.exe"
    Start-Process $psExe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}

# 1. Para o launcher em execucao
Write-Step "Encerrando launcher em execucao..."
$pidFile = Join-Path $InstallDir "MestreDoPC-Launcher.pid"
if (Test-Path $pidFile) {
    try {
        $procId = [int](Get-Content $pidFile -Raw).Trim()
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
    } catch { }
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}
Write-Ok "Launcher encerrado."

# 2. Tarefas agendadas
Write-Step "Removendo tarefas agendadas..."
foreach ($tn in @("MestreDoPC_Admin_Launcher", "MestreDoPC_Startup")) {
    try {
        Unregister-ScheduledTask -TaskName $tn -Confirm:$false -ErrorAction Stop
        Write-Ok "Tarefa '$tn' removida."
    } catch {
        Write-Warn2 "Tarefa '$tn' nao encontrada (ou ja removida)."
    }
}

# 3. Entrada MCP no Claude Desktop
if (-not $KeepMcpConfig) {
    # Remove do Claude Code CLI se existir
    $claudeCli = Get-Command claude -ErrorAction SilentlyContinue
    if ($claudeCli) {
        try {
            & claude mcp remove mestre_do_pc --scope user 2>$null | Out-Null
            Write-Ok "MCP removido do Claude Code."
        } catch { }
    }

    Write-Step "Removendo MCP do Claude Desktop..."
    $claudeCfgFile = Join-Path $env:APPDATA "Claude\claude_desktop_config.json"
    if (Test-Path $claudeCfgFile) {
        try {
            function ConvertTo-HashtableDeep {
                param($obj)
                if ($null -eq $obj) { return $null }
                if ($obj -is [System.Collections.IDictionary]) { return $obj }
                if ($obj -is [System.Management.Automation.PSCustomObject]) {
                    $h = [ordered]@{}
                    foreach ($p in $obj.PSObject.Properties) { $h[$p.Name] = ConvertTo-HashtableDeep $p.Value }
                    return $h
                }
                if ($obj -is [System.Collections.IEnumerable] -and -not ($obj -is [string])) {
                    return @($obj | ForEach-Object { ConvertTo-HashtableDeep $_ })
                }
                return $obj
            }

            $raw = Get-Content $claudeCfgFile -Raw
            $parsed = $raw | ConvertFrom-Json
            $cfg = ConvertTo-HashtableDeep $parsed

            if ($cfg -is [System.Collections.IDictionary] -and
                $cfg.Contains("mcpServers") -and
                $cfg["mcpServers"] -is [System.Collections.IDictionary] -and
                $cfg["mcpServers"].Contains("mestre_do_pc")) {
                $cfg["mcpServers"].Remove("mestre_do_pc") | Out-Null
                ($cfg | ConvertTo-Json -Depth 10) | Set-Content -Path $claudeCfgFile -Encoding UTF8
                Write-Ok "Entrada 'mestre_do_pc' removida."
            } else {
                Write-Warn2 "Entrada 'mestre_do_pc' nao encontrada no config."
            }
        } catch {
            Write-Warn2 "Nao foi possivel editar $claudeCfgFile : $($_.Exception.Message)"
        }
    }
}

# 4. Atalhos
Write-Step "Removendo atalhos..."
$shortcuts = @(
    (Join-Path ([Environment]::GetFolderPath("Desktop"))  "Mestre do PC V10.lnk"),
    (Join-Path ([Environment]::GetFolderPath("Desktop"))  "Mestre do PC.lnk"),
    (Join-Path ([Environment]::GetFolderPath("Programs")) "Mestre do PC V10.lnk"),
    (Join-Path ([Environment]::GetFolderPath("Programs")) "Mestre do PC.lnk")
)
foreach ($lnk in $shortcuts) {
    if (Test-Path $lnk) { Remove-Item $lnk -Force -ErrorAction SilentlyContinue }
}
Write-Ok "Atalhos removidos."

Write-Host ""
Write-Host "==================================================" -ForegroundColor Green
Write-Host " DESINSTALACAO CONCLUIDA" -ForegroundColor Green
Write-Host "==================================================" -ForegroundColor Green
Write-Host " Diretorio '$InstallDir' foi mantido."             -ForegroundColor Gray
Write-Host " Apague manualmente se nao for usar mais."          -ForegroundColor Gray
Write-Host ""

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUDwWGC8kD52lBptKfsZlqCCwy
# 5AWgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUpQPj7owz00EGTiGCr1cWdFKADwMwDQYJKoZI
# hvcNAQEBBQAEggEAAMQeZicxvuKDoQAfEvVGeZWRRgc4oYcGJQfh1p271QIpSrsd
# JPHiB+fA4j6gtz9Cl4wsie6XcMRTTESgK6CkY+C58SuyqV1ZDaIDKRU9Z4p5sIuN
# 4t1cWQvccfPn0eOst28tzFlVlir7tOH2NQ4OjCs0u41tf/FtQGvfB1MZwkZ4UOao
# cVSF6FtSJaY2RIC3w1BfnJpKojUkQZk5TqhCVq/w2tAcfdoZS8XSRARjFHDcDAn3
# 6AqiVZy0armTG+Ej01IvrULqN93lZdADX5OM85EVzhvh3eJnA5HOYzgekTSBDfVE
# plOTkuY3CtlYdmu/eBKa3gcrR25UsgQyJkfZSw==
# SIG # End signature block
