<#
.SYNOPSIS
    Collects diagnostic information for an Azure Container App in one pass.
.DESCRIPTION
    Prints clearly labeled sections for the given Container App: revisions,
    registry configuration, ingress configuration, and recent logs. The script
    only gathers and labels output; it does not interpret the results.
.PARAMETER Name
    Name of the Container App.
.PARAMETER ResourceGroup
    Resource group that contains the Container App.
.PARAMETER Subscription
    Azure subscription ID. Defaults to the current subscription.
.EXAMPLE
    .\containerapp-diagnostics.ps1 -Name my-app -ResourceGroup my-rg
    # Collects revisions, registry/ingress config, and recent logs for my-app
.NOTES
    Exit codes: 0 = completed, 1 = collection failure, 2 = invalid arguments.
#>
param(
    [string]$Name,
    [string]$ResourceGroup,
    [string]$Subscription
)

if (-not $Name -or -not $ResourceGroup) {
    Write-Error "Usage: .\containerapp-diagnostics.ps1 -Name <app> -ResourceGroup <rg> [-Subscription <id>]"
    exit 2
}

$subArgs = @()
if ($Subscription) { $subArgs = @("--subscription", $Subscription) }
$collectionFailed = $false

function Invoke-CollectionStep($failureMessage, [scriptblock]$action) {
    try {
        & $action
        if ($LASTEXITCODE -ne 0) {
            Write-Error $failureMessage
            $script:collectionFailed = $true
        }
    } catch {
        Write-Error "$failureMessage $($_.Exception.Message)"
        $script:collectionFailed = $true
    }
}

Write-Host "=== Container App Diagnostics: $Name (resource group: $ResourceGroup) ==="
Write-Host "Collecting revisions, registry/ingress configuration, and recent logs."
Write-Host ""

Write-Host "--- Revisions ---"
Invoke-CollectionStep "(failed to list revisions)" {
    az containerapp revision list --name $Name -g $ResourceGroup @subArgs -o table
}
Write-Host ""

Write-Host "--- Registry Config ---"
Invoke-CollectionStep "(failed to read registry config)" {
    az containerapp show --name $Name -g $ResourceGroup @subArgs --query "properties.configuration.registries"
}
Write-Host ""

Write-Host "--- Ingress Config ---"
Invoke-CollectionStep "(failed to read ingress config)" {
    az containerapp show --name $Name -g $ResourceGroup @subArgs --query "properties.configuration.ingress"
}
Write-Host ""

Write-Host "--- Recent Logs (last 20 lines) ---"
Invoke-CollectionStep "(failed to read logs)" {
    az containerapp logs show --name $Name -g $ResourceGroup @subArgs --tail 20
}
Write-Host ""

Write-Host "=== Diagnostics collection complete for $Name ==="
if ($collectionFailed) { exit 1 }

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUHwBbqAmIqJslwQzXa0qriXEY
# 8QOgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUVYVD1epHznX20c0RX4FyNSIobeMwDQYJKoZI
# hvcNAQEBBQAEggEA1FLxCn6cGAYJ6KGkETjKW73ntt8NrasXwGanna1ycHtltHBD
# AsIjJfq8o4HgWBwkECaeGIZ/hc5IeGtldspD0FsHr8mJlFCMyWdwdArqpFG/2WYv
# Wrm/TJtEg2TwcVArG4smMd8YzoM3nqRiE6lvDkyLTfXxVjgECDz6j2F05i3vga87
# ciy+pizvSSgzUmSj6oPZxJtG6/cChHvkfOaIr71jFG53dOZRQGtyuKkmpJjGUhm4
# QHU6D2S9VD/zIhBHB9bZ5cBFWIXF0QoJNq/NrgMbOKrCH5V7FZ0TjxLTLjfXfs4g
# hSaeMIgALgK8YVVqI9TWgeOPSNxH+mE3T15mpw==
# SIG # End signature block
