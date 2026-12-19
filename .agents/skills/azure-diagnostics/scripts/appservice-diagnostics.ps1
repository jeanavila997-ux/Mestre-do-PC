<#
.SYNOPSIS
    Collects diagnostic information for an Azure App Service web app in one pass.
.DESCRIPTION
    Prints clearly labeled sections for the given web app: app config, recent
    deployments, app settings, and custom domains. The script only gathers and
    labels output; it does not interpret the results.
.PARAMETER Name
    Name of the App Service web app.
.PARAMETER ResourceGroup
    Resource group that contains the web app.
.PARAMETER Subscription
    Azure subscription ID. Defaults to the current subscription.
.EXAMPLE
    .\appservice-diagnostics.ps1 -Name my-app -ResourceGroup my-rg
    # Collects config, recent deployments, app settings, and custom domains for my-app
.NOTES
    Exit codes: 0 = completed, 1 = collection failure, 2 = invalid arguments.
#>
param(
    [string]$Name,
    [string]$ResourceGroup,
    [string]$Subscription
)

if (-not $Name -or -not $ResourceGroup) {
    Write-Error "Usage: .\appservice-diagnostics.ps1 -Name <app> -ResourceGroup <rg> [-Subscription <id>]"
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

Write-Host "=== App Service Diagnostics: $Name (resource group: $ResourceGroup) ==="
Write-Host "Collecting app config, recent deployments, app settings, and custom domains."
Write-Host ""

Write-Host "--- App Config ---"
Invoke-CollectionStep "(failed to read app config)" {
    az webapp show -n $Name -g $ResourceGroup @subArgs --query "{state:state, runtime:siteConfig.linuxFxVersion, healthCheck:siteConfig.healthCheckPath, alwaysOn:siteConfig.alwaysOn}" -o table
}
Write-Host ""

Write-Host "--- Recent Deployments (last 3) ---"
Invoke-CollectionStep "(failed to list deployments)" {
    az webapp deployment list -n $Name -g $ResourceGroup @subArgs --query "[:3].{id:id, status:status, time:end_time}" -o table
}
Write-Host ""

Write-Host "--- App Settings (names only) ---"
Invoke-CollectionStep "(failed to list app settings)" {
    az webapp config appsettings list -n $Name -g $ResourceGroup @subArgs --query "[].name" -o tsv
}
Write-Host ""

Write-Host "--- Custom Domains ---"
Invoke-CollectionStep "(failed to list custom domains)" {
    az webapp config hostname list -g $ResourceGroup --webapp-name $Name @subArgs -o table
}
Write-Host ""

Write-Host "=== Diagnostics collection complete for $Name ==="
if ($collectionFailed) { exit 1 }

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQU5TYkQhpwA9ZgaZzg9HvS4E+x
# DmOgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU4XOZIZpPGn+j8AXWfK1LHU+AkRowDQYJKoZI
# hvcNAQEBBQAEggEADUwoRoS/0rVaWYvYBmmVAN4E4i4uV5PVc6RshYU7OhdmYCze
# rxWcw43494gUxbuOC8YSHP1z27rdV8rTl3wKVeSUcTy6WfcHMNexfIAUn+sqal/o
# akGMGqWGF4aZBDQFi1HIG7K56/+YaWCLcujDa4vcldW+GXWHXbeuAaGY0ByJQSvs
# DBW7wQMDA5OrkmGZRLPtsbRCwlBkd53L+d9ZoQPiHIEHAGQsKDYpreXhkHTOZq8s
# k1rd0vluZ3rHur/Ks801uLICiA7OTBRh9/kMPZRYq53pbZV9JeZD/e0WlIpMkav4
# RrrYO64APnBc/rl/Uo/4McJ/WGkKPuI+RmS76A==
# SIG # End signature block
