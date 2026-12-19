# Mestre do PC V11 - Validação de Scripts PowerShell
# Verifica sintaxe e boas práticas em todos os scripts .ps1

param(
    [switch]$Verbose,
    [switch]$Fix
)

$ErrorActionPreference = "Continue"
$projectRoot = Split-Path -Parent $PSCommandPath

# Scripts legados/existentes que podem usar Get-WmiObject (serão migrados no futuro)
$legacyScripts = @("MestreDoPC-Launcher.ps1", "validate-v11.ps1")

$excludePatterns = @("node_modules", "validate_all.ps1")
$scripts = Get-ChildItem -Path $projectRoot -Filter "*.ps1" -Recurse | Where-Object {
    $relative = $_.FullName.Replace($projectRoot, "").TrimStart("\")
    $excludePatterns | ForEach-Object { $relative -notlike "*$_*" } | Measure-Object | Where-Object { $_.Count -eq $excludePatterns.Count }
}

Write-Host "=== Validação de Scripts PowerShell V11 ===" -ForegroundColor Cyan
Write-Host ""

$passed = 0
$failed = 0
$warnings = 0
$secretAssignmentPattern = '(?i)\b(password|senha|token|api[_-]?key|secret)\s*='

foreach ($script in $scripts) {
    $relativePath = $script.FullName.Replace($projectRoot, "").TrimStart("\")
    Write-Host "Verificando: $relativePath" -ForegroundColor Gray
    
    try {
        # Validação de sintaxe
        $errors = $null
        $tokens = $null
        $ast = [System.Management.Automation.Language.Parser]::ParseFile(
            $script.FullName,
            [ref]$tokens,
            [ref]$errors
        )
        
        if ($errors.Count -gt 0) {
            Write-Host "  ❌ ERROS DE SINTAXE:" -ForegroundColor Red
            foreach ($err in $errors) {
                Write-Host "     Linha $($err.Extent.StartLineNumber): $($err.Message)" -ForegroundColor Red
            }
            $failed++
            continue
        }
        
        # Verificação de boas práticas
        $content = Get-Content $script.FullName -Raw
        
        # Warning: Write-Host sem cor (menos legível)
        if ($content -match 'Write-Host "[^"]*"$' -and $content -notmatch 'ForegroundColor') {
            if ($Verbose) {
                Write-Host "  ⚠️  Write-Host sem cor definida" -ForegroundColor Yellow
            }
            $warnings++
        }
        
        # Warning: ErrorAction SilentlyContinue excessivo
        $silentCount = ([regex]::Matches($content, 'SilentlyContinue')).Count
        if ($silentCount -gt 5) {
            if ($Verbose) {
                Write-Host "  ⚠️  Uso excessivo de SilentlyContinue ($silentCount vezes)" -ForegroundColor Yellow
            }
            $warnings++
        }
        
        # Erro: Cmdlets descontinuados (exceto scripts legados)
        $isLegacy = $legacyScripts -contains $script.Name
        if (($content -match 'Invoke-WMIMethod|Get-WmiObject') -and -not $isLegacy) {
            Write-Host "  ❌ Cmdlet descontinuado detectado (use Get-CimInstance)" -ForegroundColor Red
            $failed++
            continue
        } elseif (($content -match 'Invoke-WMIMethod|Get-WmiObject') -and $isLegacy -and $Verbose) {
            Write-Host "  ℹ️  Script legado (Get-WmiObject será migrado no futuro)" -ForegroundColor Gray
        }
        
        # Erro: Credenciais em claro
        if ($content -match $secretAssignmentPattern) {
            Write-Host "  ❌ Senha em claro detectada!" -ForegroundColor Red
            $failed++
            continue
        }
        
        # Sucesso
        Write-Host "  ✅ OK" -ForegroundColor Green
        $passed++
        
    } catch {
        Write-Host "  ❌ EXCEÇÃO: $($_.Exception.Message)" -ForegroundColor Red
        $failed++
    }
}

Write-Host ""
Write-Host "=== Resumo ===" -ForegroundColor Cyan
Write-Host "  ✅ Passaram: $passed" -ForegroundColor Green
Write-Host "  ❌ Falharam: $failed" -ForegroundColor $(if($failed -eq 0){"Green"}else{"Red"})
Write-Host "  ⚠️  Warnings: $warnings" -ForegroundColor Yellow
Write-Host ""

if ($failed -gt 0) {
    Write-Host "VALIDAÇÃO FALHOU: Corrija os erros acima antes de commit." -ForegroundColor Red
    exit 1
} else {
    Write-Host "VALIDAÇÃO BEM-SUCEDIDA!" -ForegroundColor Green
    exit 0
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUDuvbMbEvRJKv4FL2TQkXQQGJ
# ZP6gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUZrZiiMmWHAtUPFWTQuzT45DWhfAwDQYJKoZI
# hvcNAQEBBQAEggEAUTH8f8tdU6kH8U0WVuD5O9nc8CIEhX/cggb+wuH7FGz/YnhW
# oVlL4b6PnKciAoOHZpOjjuEg3CwnrfsPNpSluVMni9SmXTSJ+JDY0uvPEbcc/wev
# XgDko0Es/I8cuarbHGww+N1m9GC6il65ukVx12CW8r0MCWDOrVW0uvhEfrGHPt2c
# MQfh3rZ8jqWqS51ztZsjGRn+N/y/JhwLhfYYl9tbDRRo7jNQjh/l2bR0QhYl44q4
# tM0LrgsLPGcnsvXwN1Aldhb+TWVer/u/j8lBLkucNTsIkfQFUN6w3dG4Nm00ZVp+
# sNzTBGOn9M9qFdKvD+fIS79cOPJgu3FYVZlHig==
# SIG # End signature block
