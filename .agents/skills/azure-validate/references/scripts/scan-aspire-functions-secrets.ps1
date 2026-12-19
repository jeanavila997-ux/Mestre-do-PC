<#
.SYNOPSIS
    Aspire + Azure Functions secret-storage pre-provisioning scan.
.DESCRIPTION
    Decides whether the AzureWebJobsSecretStorageType=Files fix is required by
    scanning C# source for the Aspire Functions builder call and the setting.

    Logic:
      1. Find *.cs files that call AddAzureFunctionsProject.
      2. For each, check whether the same file already sets AzureWebJobsSecretStorageType.
      3. Files with the call but missing the setting -> fix required.

    Prints a single verdict — NOT APPLICABLE, ALREADY CONFIGURED, or FIX REQUIRED
    (with the matching file(s) and line(s)). Exit code is 0 for every verdict;
    a non-zero exit only indicates a usage/environment error.
.PARAMETER Path
    Directory to scan. Defaults to the current directory.
.EXAMPLE
    .\scan-aspire-functions-secrets.ps1
    # Scan the current directory
.EXAMPLE
    .\scan-aspire-functions-secrets.ps1 -Path ./src
    # Scan a specific directory
#>
param(
    [string]$Path = "."
)

# Leave $ErrorActionPreference at its default ("Continue") so that Write-Error
# below is non-terminating and the explicit `exit` codes are honored.

if (-not (Test-Path -LiteralPath $Path -PathType Container)) {
    Write-Error "'$Path' is not a directory."
    exit 2
}

$call = "AddAzureFunctionsProject"
$setting = "AzureWebJobsSecretStorageType"

# Collect *.cs files that reference AddAzureFunctionsProject.
$matches = Get-ChildItem -Path $Path -Recurse -File -Filter "*.cs" |
    Where-Object { Select-String -Path $_.FullName -SimpleMatch -Pattern $call -Quiet }

if (-not $matches) {
    Write-Output "VERDICT: NOT APPLICABLE"
    Write-Output "No '$call' call found in any *.cs file under '$Path'."
    Write-Output "The Functions secret-storage check does not apply - skip it."
    exit 0
}

# Partition matching files by whether they already configure the setting.
$needsFix = @()
$configured = @()
foreach ($file in $matches) {
    if (Select-String -Path $file.FullName -SimpleMatch -Pattern $setting -Quiet) {
        $configured += $file
    } else {
        $needsFix += $file
    }
}

if ($needsFix.Count -eq 0) {
    Write-Output "VERDICT: ALREADY CONFIGURED"
    Write-Output "Every file that calls '$call' already sets '$setting':"
    foreach ($file in $configured) {
        $line = (Select-String -Path $file.FullName -SimpleMatch -Pattern $setting |
            Select-Object -First 1).LineNumber
        Write-Output "  - $($file.FullName) (line $line)"
    }
    Write-Output "No change required."
    exit 0
}

Write-Output "VERDICT: FIX REQUIRED"
Write-Output "The following file(s) call '$call' but do NOT set '$setting':"
foreach ($file in $needsFix) {
    $line = (Select-String -Path $file.FullName -SimpleMatch -Pattern $call |
        Select-Object -First 1).LineNumber
    Write-Output "  - $($file.FullName) (line $line)"
}
Write-Output ""
Write-Output "Add .WithEnvironment(`"$setting`", `"Files`") to the AddAzureFunctionsProject"
Write-Output "builder chain in each file above BEFORE running 'azd provision'."
exit 0

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUAV7syRZgcbk5E85dLj5LIXDs
# vyGgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUjmWg3D+bGQlXPIwrz/fBxqy8sZ0wDQYJKoZI
# hvcNAQEBBQAEggEAJi0o08Qvmwsci3UIVueg/UdY9Nw83RVSFL9RoTvxcq8y6wyr
# dG3XC8ICD5UEEJ8moQ7Oh2YUzeLgZ2T18ma1dy5+bqIDPMSi4uS6AWSjQbi2qGr7
# mZTO+HhxH6g9ezNGFISSO6xvxJOSS7RtIL3KEAHgF03qds8S6V23L+PKPxc95GK7
# X2kobWuzxxFFIGo6FMnkLVhdclaSrMY2LD0lSXau0JvOB+LXdYsbhnuqk9qheKab
# zcwkcNmqtZ99mcE5ttTvc9wTYgW5OlczcVMR8ZLmfNcHP6wLl+5Pu870TgKJXKt/
# 5+RBGaXPVnT2CzooK/jMFcDnbiVa9/kh/SrRdA==
# SIG # End signature block
