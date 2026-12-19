param(
    [string] $InstallDir = $PSScriptRoot,
    [string] $TaskName  = "MestreDoPC_Admin_Launcher",
    [switch] $Quiet
)

$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "Resolve-MestreNode.ps1")
$nodeExe = Resolve-MestreNode
if (-not $nodeExe) {
    Write-Error "Node.js não encontrado no PATH nem em %LOCALAPPDATA%\Programs\nodejs. Instale o Node.js LTS antes de registrar o launcher."
    exit 1
}

$launcherPath = Join-Path $InstallDir "v10\launcher.js"
if (-not (Test-Path $launcherPath)) {
    Write-Error "Launcher Node.js não encontrado em: $launcherPath"
    exit 1
}

$userId = [Security.Principal.WindowsIdentity]::GetCurrent().Name

try {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue | Out-Null
} catch { }

$action = New-ScheduledTaskAction `
    -Execute $nodeExe `
    -Argument "`"$launcherPath`"" `
    -WorkingDirectory (Join-Path $InstallDir "v10")

$trigger = New-ScheduledTaskTrigger -AtLogon -User $userId

# RunLevel Limited: o launcher roda como usuário comum. Operações que precisam de
# administrador abrem uma janela com UAC só para elas (v10/elevacao.js). Com Highest,
# qualquer programa do usuário que pegasse o token de sessão rodava comandos como admin.
# O nome da tarefa continua MestreDoPC_Admin_Launcher para não quebrar instalações.
$principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Hours 0)

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action   $action  `
    -Trigger  $trigger `
    -Principal $principal `
    -Settings  $settings `
    -Force | Out-Null

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop
if (-not $task) {
    Write-Error "Falha ao validar a tarefa '$TaskName'."
    exit 1
}

if (-not $Quiet) {
    Write-Host "[OK] Tarefa '$TaskName' registrada com trigger AtLogon para $launcherPath" -ForegroundColor Green
}

# exit 0 explicito: quem invoca confia em $LASTEXITCODE (install.ps1).
exit 0

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUf128MN3mZ7EBlo+iM0JE0Exc
# hRWgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUIiO66AVU3Dtj+ZJV52vfCOF1RjowDQYJKoZI
# hvcNAQEBBQAEggEAvjiojUATymcoV9QLC2gRcII672vjDCL9fbDoR4QblWJslfm3
# b0tWMyPC/el0PIplGOCwP5QsmbwsZZZxoaxOewNI0dLft/DjflxOAqh0EPXhaYp8
# Vj23Went8Ts5tfZPWUD2dHIO/ao5jcO7yYsRYcjcMsIcePPQZyDrZphh01MwxLX+
# kRSB5v25fFDni9aUF79iM+WEiMzIMSBJJE8XJUNapCHu2HIc3gb5E6ggWi1xTgW9
# 3CXEI5u4oprA6cSKcD/kVgQqcrLAKX63lShQcIbthEu7p2IXOs4DRbgTihJO1LZA
# vrAa4OBgNrTPq1nwLb3N/Sp8wVbqiRGTkdWLhA==
# SIG # End signature block
