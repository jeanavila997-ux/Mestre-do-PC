<#
.SYNOPSIS
    Generates a valid Azure App Service name from a folder name + 8 hex chars.
.DESCRIPTION
    Produces a name suitable for `az webapp create -n <name>` that satisfies
    Azure App Service naming rules:
      - lowercase a-z, 0-9, and hyphens only
      - starts with a letter, ends with letter or digit
      - total length <= 40 chars (slug truncated as needed)
      - regex: ^[a-z][a-z0-9-]{1,38}[a-z0-9]$
.PARAMETER FolderName
    Optional. The base name to derive the slug from. Defaults to the current
    working directory's leaf name.
.EXAMPLE
    .\generate-app-name.ps1
    # Uses current folder name, e.g. "my-flask-app" → "my-flask-app-a3f9c1d2"
.EXAMPLE
    .\generate-app-name.ps1 -FolderName "my-flask-app"
#>
param(
    [string]$FolderName = (Split-Path -Leaf (Get-Location))
)

$ErrorActionPreference = "Stop"

# Lowercase, replace non-[a-z0-9] with '-', collapse repeats, trim hyphens.
$slug = $FolderName.ToLowerInvariant()
$slug = [regex]::Replace($slug, '[^a-z0-9]+', '-')
$slug = [regex]::Replace($slug, '-+', '-')
$slug = $slug.Trim('-')

if ([string]::IsNullOrEmpty($slug)) {
    $slug = "app"
}

# 8 hex chars from a fresh GUID (segment before the first '-').
$suffix = [guid]::NewGuid().ToString().Split('-')[0].Substring(0, 8).ToLowerInvariant()

# Reserve 9 chars for "-XXXXXXXX" so the total stays <= 40.
$maxSlugLen = 31
if ($slug.Length -gt $maxSlugLen) {
    $slug = $slug.Substring(0, $maxSlugLen).TrimEnd('-')
}

$name = "$slug-$suffix"

# Ensure the name starts with a letter (Azure requirement). Prefix 'a' if not.
if ($name -notmatch '^[a-z]') {
    $name = "a$name"
}

# Final length guard.
if ($name.Length -gt 40) {
    $name = $name.Substring(0, 40).TrimEnd('-')
}

Write-Output $name

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUQYjL9DCXJHCmSSJ3aEwBFb59
# +6WgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUfMREXKkdJzoBfOqPCN3LsNMtgDwwDQYJKoZI
# hvcNAQEBBQAEggEAVTKbE9fiyT9k+RbfZ+dwfnbfrlL/Z/Qp1F7LC/uGnf6bVdSj
# Ll8ZaMdLzTDzdpxPp5GjJg+LqSuORS7VmGftboUdGPCFHcEe7EHH5VBADLC63b00
# oikNj12V/F8RXGyv9yEeAvZ5IMD93q5P30j5P9bDWbfECIfCLz48tannIdrveeQ6
# dZlYurQtn89u4wpDn2OfsA1B+zEfC4yYjR86d+lKWDWT5AbECvEMzIBqkCzUnOwL
# Wo1Z5ft5pcJ/GN5QOw7XAiRSUmVNqVV82s3sjAD4mBC2YdnxOQieeSwYHBHCAdYX
# OTblR6GVOTAFCLqLdqhQbYRfPIQN+SefWFd5YQ==
# SIG # End signature block
