<#
.SYNOPSIS
    Set the Container Apps environment variables that Aspire "limited mode" leaves unpopulated.

.DESCRIPTION
    When Aspire runs in "limited mode", `azd provision` creates the Azure resources
    (Container Registry, Managed Identity, Container Apps Environment) but does NOT populate the
    env vars that `azd deploy` needs to reference them. This script fills that gap.

    Run it AFTER `azd provision` but BEFORE `azd deploy`.

    The script only sets a variable if it is currently missing, and prints what it did so the
    result can be understood without re-inspecting `azd env get-values`:
      AZURE_CONTAINER_REGISTRY_ENDPOINT              <- az acr list ... [0].loginServer
      AZURE_CONTAINER_REGISTRY_MANAGED_IDENTITY_ID   <- az identity list ... [0].id
      MANAGED_IDENTITY_CLIENT_ID                     <- az identity list ... [0].clientId

.PARAMETER Environment
    Optional azd environment name (forwarded to `azd env` calls).
    Defaults to the current/default azd environment.

.EXAMPLE
    ./set-aspire-aca-env.ps1

.EXAMPLE
    ./set-aspire-aca-env.ps1 -Environment my-azd-env
#>

param(
    [string]$Environment
)

# Shared `-e <name>` argument list for azd calls (empty when no env name given).
$azdEnvArgs = @()
if ($Environment) {
    $azdEnvArgs = @('-e', $Environment)
}

# Capture azd environment values and verify the call succeeded. PowerShell does not treat a
# native command's non-zero exit code as a terminating error, so check $LASTEXITCODE explicitly
# rather than relying on $ErrorActionPreference.
$azdOutput = azd env get-values @azdEnvArgs
if ($LASTEXITCODE -ne 0) {
    Write-Error "'azd env get-values' failed with exit code $LASTEXITCODE. Run 'azd provision' before this script so the azd environment is available."
    exit 1
}

# Load azd environment values into a hashtable.
$azdValues = @{}
foreach ($line in $azdOutput) {
    if (-not $line) { continue }
    $name, $value = $line.Split('=', 2)
    $azdValues[$name] = $value.Trim('"')
}

$rgName = $azdValues['AZURE_RESOURCE_GROUP']
if (-not $rgName) {
    Write-Error "AZURE_RESOURCE_GROUP is not set in the azd environment. Run 'azd provision' before this script so the resource group is available."
    exit 1
}

function Set-IfMissing {
    param(
        [string]$VarName,
        [string]$Description,
        [scriptblock]$ValueCommand
    )

    $existing = $azdValues[$VarName]
    if ($existing) {
        Write-Host "${VarName}: already present ($existing)"
        return
    }

    $value = (& $ValueCommand)
    if (-not $value) {
        Write-Error "Could not resolve $VarName ($Description) in resource group '$rgName'. Confirm 'azd provision' completed and the resource exists."
        exit 1
    }

    azd env set @azdEnvArgs $VarName $value
    Write-Host "${VarName}: set to $value"
}

Write-Host "Resource group: $rgName"

Set-IfMissing `
    -VarName 'AZURE_CONTAINER_REGISTRY_ENDPOINT' `
    -Description 'container registry login server' `
    -ValueCommand { az acr list --resource-group $rgName --query "[0].loginServer" -o tsv }

Set-IfMissing `
    -VarName 'AZURE_CONTAINER_REGISTRY_MANAGED_IDENTITY_ID' `
    -Description 'managed identity resource id' `
    -ValueCommand { az identity list --resource-group $rgName --query "[0].id" -o tsv }

Set-IfMissing `
    -VarName 'MANAGED_IDENTITY_CLIENT_ID' `
    -Description 'managed identity client id' `
    -ValueCommand { az identity list --resource-group $rgName --query "[0].clientId" -o tsv }

Write-Host "Aspire Container Apps environment variables are ready for 'azd deploy'."

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUogcgbIxNIGZGHCgYe6SeKnjO
# vhOgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU1bmdf/BghlluaHF8BwW40CXrBf4wDQYJKoZI
# hvcNAQEBBQAEggEAu4a/fjPZW78XA63p9DwfqejeZycWF526tQSzWLAU2w9365YP
# U137v3a0vpA4ImLNibvuhdb87SU5CUYP+9plGfAX1o8hiNO+SL4HXROITC3I3KHI
# uGGcMRd9ly3KslRydbQ2z3Qo1tglwqLHM0ZL5vVx4heewXvIL0VKFFiA2qgLyN3I
# Y/RA8vuOm5PANeigE1OdALNDxsUKali5RKQuAfb/VoRzLAWWggHQtyrzkSf6RHi1
# Tz53bzmdxeAzRGf4InsJEabEvZj0eGPjS/njrK5vdyAPtcOqxd1EnxTfGra++5yL
# ToERTP31at8f0KqaDqZg1U77pFIioeQ1MIVtdg==
# SIG # End signature block
