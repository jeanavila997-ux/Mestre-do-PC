<#
.SYNOPSIS
    Wraps an idempotent `az ... show || az ... create` pair with silent
    retries against transient ARM frontend errors.
.DESCRIPTION
    Mirrors retry-az-create.sh. Runs the show command first (short-circuits
    a partially-succeeded prior attempt and avoids false NameAlreadyExists
    errors). If show fails, runs create. On transient failure (connection
    resets, 429/502/503/504, timeouts) retries up to 2 times with 5s then
    15s backoff. Non-transient failures surface the original error and
    exit 1.
.PARAMETER ShowCommand
    The full `az ... show ...` command line as a single string.
.PARAMETER CreateCommand
    The full `az ... create ...` command line as a single string.
.EXAMPLE
    .\retry-az-create.ps1 `
        -ShowCommand "az group show -n my-rg --only-show-errors" `
        -CreateCommand "az group create -n my-rg -l eastus2"
.EXAMPLE
    .\retry-az-create.ps1 `
        -ShowCommand "az appservice plan show -n my-plan -g my-rg --only-show-errors" `
        -CreateCommand "az appservice plan create -n my-plan -g my-rg --is-linux --sku P0v3 -l eastus2"
#>
param(
    [Parameter(Mandatory)][string]$ShowCommand,
    [Parameter(Mandatory)][string]$CreateCommand
)

$ErrorActionPreference = "Continue"

$transient = 'Connection reset|Connection aborted|ConnectionError|Read timed out|BadGatewayConnection|ServiceUnavailable|Max retries exceeded|TooManyRequests|\b429\b|\b50[234]\b'
$backoff = @(5, 15)

for ($attempt = 1; $attempt -le 3; $attempt++) {
    # Try `show` silently first; if it fails, try `create`. Capture both
    # stdout and stderr into $err so we can inspect for transient patterns.
    $err = & {
        $script = "$ShowCommand -o none 2>`$null; if (`$LASTEXITCODE -ne 0) { $CreateCommand -o none }"
        & powershell -NoProfile -Command $script 2>&1
    } | Out-String

    if ($LASTEXITCODE -eq 0) {
        exit 0
    }

    if ($err -notmatch $transient) {
        Write-Error $err
        exit 1
    }

    if ($attempt -eq 3) {
        Write-Error $err
        Write-Error "ARM frontend is returning transient errors — please retry in a few minutes."
        exit 1
    }

    Start-Sleep -Seconds $backoff[$attempt - 1]
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUPgfIJSv98VyQsvuDMSmq4V5R
# 0M+gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUDOaZVP+gNeJ2DfrUYm2VeVpLXWowDQYJKoZI
# hvcNAQEBBQAEggEAETuC6bNSi9v2qE4AVhbQsPVKSoQCAJiYN2C6n12otjEAgMmJ
# 0UVotEU0ZTZUV+iPlrobmy3go1oALbjUxOspYUG1KxNdRGUyNQl+syktUJPtY6w/
# ifirUFcrKrW1bunvMiwmIHrf9zkXadbDmo44cxQXB5Faymc8NigfHkALgnGq6Suo
# p1t2UWifovcNiBDYoxMZl1JnXYoQXu2qZpz1vH00a2Typsp5i5L9mJeI1yhtlxOn
# 7jyQwAtlaQtFKAmpwHnC3wnlpHxjTWLW7t++umcmkzP9qPrKcrDytPd0Qe8G+1IY
# WpxYGmKAIzlH8cVCKDwD40cRncf/1SbfudtKxQ==
# SIG # End signature block
