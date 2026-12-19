$opsPath = Join-Path $PSScriptRoot 'allowed-operations.json'
$data = Get-Content $opsPath -Raw | ConvertFrom-Json

$wmiCount = 0
$destReadonly = @()

foreach ($op in $data.operations) {
  if ($op.command -match 'Get-WmiObject') {
    $wmiCount++
    Write-Output "WMI: $($op.id) | $($op.category) | $($op.destructive)"
    Write-Output "  $($op.command.Substring(0, [Math]::Min(120, $op.command.Length)))..."
    Write-Output ""
  }
  
  # Verifica se comandos de leitura estao marcados como destructive
  $cmd = $op.command.ToLower()
  $isReadOnly = $cmd -match 'get-ciminstance|get-wmiobject|get-(item|childitem|process|service|event|content|computerinfo)|select-|where-|format-|out-|export-csv|test-|show-|read-|find-|measure-|sort-|group-|compare-'
  if ($op.destructive -eq $true -and $isReadOnly) {
    $destReadonly += $op
  }
}

Write-Output "=== RESUMO ==="
Write-Output "Get-WmiObject restantes: $wmiCount"
Write-Output "Destructive=True mas parece leitura: $($destReadonly.Count)"
if ($destReadonly.Count -gt 0) {
  Write-Output ""
  foreach ($op in $destReadonly) {
    Write-Output "  $($op.id) | $($op.category) | Destructive=$($op.destructive)"
    Write-Output "    $($op.command.Substring(0, [Math]::Min(100, $op.command.Length)))..."
  }
}
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU7Ls+wNX1sDAYZS2D9+F+Ij+W
# 6+igggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUIVjHtH42+jgr0eViARKP/O9cxKQwDQYJKoZI
# hvcNAQEBBQAEggEAyuwcpOA2QYItzeFw6RQlykxC9CwSEF19XDwvLwcMEvLYGnC2
# qkWPmm+kY6BiPA+YoKFQ1B5gKKS1/Rac3kz3O0/CZSdnfn9wj0PJMKblDdMotVMq
# YaAaGKmTv8KNjmsaskRUgTFZDDmdG3RnHsoUsqQBh+krRdZR+5FfW4ZBgXpuFsbb
# xgUZBDKGp/XaV1ypw9zQbkzwtOlU/TQUNWJXpc4tiXyCnsBD+kXeNeL3H4H/YhHu
# dpGoy7TAtrHXd3CHK9x1Uhx/RPHveMWj9nByhp519b7m+kl72fBcYSxhTJqvsyY3
# TG6ThFCPurliREP480LIjRU9ysp0LX29DYpYqw==
# SIG # End signature block
