$opsPath = Join-Path $PSScriptRoot 'allowed-operations.json'
$data = Get-Content $opsPath -Raw | ConvertFrom-Json

# Palavras-chave que indicam comando destrutivo de verdade
$destructiveKeywords = @(
  'Remove-Item', 'Remove-', 'Stop-Process', 'Stop-Service', 'Disable-',
  'Uninstall-', 'Clear-', 'Reset-', 'Delete', 'del ', 'rd ', 'rmdir',
  'format ', 'diskpart', 'reg delete', 'netsh .*delete', 'schtasks /delete',
  'taskkill', 'Stop-Computer', 'Restart-Computer', 'shutdown',
  'Set-ExecutionPolicy', 'Set-MpPreference', 'Action=Block',
  'New-Item .*Remove', 'Out-Null.*Remove', 'foreach.*Remove-Item'
)

function Test-Destructive($command) {
  $cmd = $command.ToLower()
  foreach ($kw in $destructiveKeywords) {
    if ($cmd -match $kw.ToLower()) { return $true }
  }
  return $false
}

$wmiFixed = 0
$destFixed = 0
$catFixed = 0

foreach ($op in $data.operations) {
  $changed = $false
  
  # 1. Get-WmiObject -> Get-CimInstance
  if ($op.command -match 'Get-WmiObject') {
    $op.command = $op.command -replace 'Get-WmiObject', 'Get-CimInstance'
    $wmiFixed++
    $changed = $true
  }
  
  # 2. Destructive: True -> False se o comando e so leitura
  if ($op.destructive -eq $true -and -not (Test-Destructive $op.command)) {
    Write-Output "DEST FIX: $($op.id) | $($op.category) | comando nao e destrutivo"
    $op.destructive = $false
    $destFixed++
    $changed = $true
  }
  
  # 3. Categoria Backup -> Drivers para operacoes de driver
  if ($op.id -match 'driver' -and $op.category -eq 'Backup') {
    $op.category = 'Drivers'
    $catFixed++
    $changed = $true
  }
  
  if ($changed) {
    Write-Output "  -> $($op.id) | cat=$($op.category) | dest=$($op.destructive)"
  }
}

$data | ConvertTo-Json -Depth 10 | Set-Content $opsPath -Encoding UTF8

Write-Output ""
Write-Output "=== RESUMO ==="
Write-Output "Get-WmiObject -> Get-CimInstance: $wmiFixed corrigidos"
Write-Output "Destructive True -> False: $destFixed corrigidos"
Write-Output "Categoria Backup -> Drivers: $catFixed corrigidos"
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUoaypffyGW/MXWLtwANo9p1uf
# UlygggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU/3VtlvTn+W6Q43W0FYi78ixbg0wwDQYJKoZI
# hvcNAQEBBQAEggEAfkNQJk5m4z9+qVRJXISDHtQZ1Hz7vuRdfPQIRhQm2F9FPQM7
# pwwt/w4JbkYkF0Siw6H2fApDE3sujr8Pud73M1fVCuT6d1LKj2dfNfe2zfDOZf62
# S9pwYGPgLyVzo9UsKoPqyufZgVZpT4hK2N/MOg0l5wzRNjZVw+qF7U9+3XG5GmXX
# nsqVR652UEbzUl1l8S7lWcMrb81gC9MtX+NK4nUIPAiKH8pc1JzX+1rfG2WN9Hu+
# uicRBz/Qt1IyvImEPiHeCQvPJ4zJCgoG5Z/95eQeDBHdSoSR+NzA0XocbVQrf/f6
# EmHTJFsiiBNDx/cjFDZlFzrH/B1dLJI/bRhaLw==
# SIG # End signature block
