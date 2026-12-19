#Requires -Version 7
<#
.SYNOPSIS
  Copia as skills-globais do Mestre do PC para pastas de agentes CLI.

.DESCRIPTION
  Cada skill vira DESTINO\<nome-slug>\SKILL.md
  Analogia: é o "robocopy de manuais" — um livro na estante do projeto,
  cópias nas estantes de cada agente.

.EXAMPLE
  pwsh -File .\sincronizar-para-agentes.ps1
  pwsh -File .\sincronizar-para-agentes.ps1 -WhatIf
  pwsh -File .\sincronizar-para-agentes.ps1 -Destinos claude,grok
#>
param(
  [string[]] $Destinos = @('claude', 'codex', 'grok', 'agents'),
  [switch] $WhatIf
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot

$map = @{
  claude = Join-Path $env:USERPROFILE '.claude\skills'
  codex  = Join-Path $env:USERPROFILE '.codex\skills'
  grok   = Join-Path $env:USERPROFILE '.grok\skills'
  agents = Join-Path $env:USERPROFILE '.agents\skills'
}

$skills = Get-ChildItem -Path $Root -Recurse -Filter 'SKILL.md' |
  Where-Object { $_.Directory.Name -notmatch '^(relatorios)$' }

if (-not $skills) {
  Write-Error "Nenhuma SKILL.md encontrada em $Root"
}

Write-Host "Skills encontradas: $($skills.Count)"

foreach ($key in $Destinos) {
  $k = $key.ToLowerInvariant()
  if (-not $map.ContainsKey($k)) {
    Write-Warning "Destino desconhecido: $key (use claude,codex,grok,agents)"
    continue
  }
  $destRoot = $map[$k]
  if (-not (Test-Path $destRoot)) {
    if ($WhatIf) {
      Write-Host "[WhatIf] criaria $destRoot"
    } else {
      New-Item -ItemType Directory -Force -Path $destRoot | Out-Null
    }
  }

  foreach ($skillFile in $skills) {
    $slug = $skillFile.Directory.Name
    $targetDir = Join-Path $destRoot $slug
    $targetFile = Join-Path $targetDir 'SKILL.md'
    if ($WhatIf) {
      Write-Host "[WhatIf] $slug -> $targetFile"
      continue
    }
    New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
    Copy-Item -LiteralPath $skillFile.FullName -Destination $targetFile -Force
    Write-Host "OK $k/$slug"
  }
}

Write-Host "Concluido."

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUEsczye2QFIm+mqMV7MnQ1MVs
# vD2gggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUVJ5T3gTsLNyf99yH/sGxkW3gi30wDQYJKoZI
# hvcNAQEBBQAEggEAQqDwze1+trtTff9Bthgq0d7udSizhFPqEUl6YOYi4WmppunX
# 3Bk5/hO+zQgkBYE8Wf76uVfQMDILAtN4laOpr0BuXMoTeIUpBBETeAR8OpxbPkyE
# uhgI/tiov8yuxeGGWXs/SIWWp+IBeG/hVOx4v8ev7rEMLYSeDcoBCrwVsVsK2hrZ
# CIODIfEvTv5exerrebHr+TREYsP0aSDOodioaF/JU9D69HpXIY1oGo+WLY16ccJt
# rv8q3LNc65MjWBzvxPVNQLkiaBNijatxVKO59eiubNi9bzMn+Ob2HwZdA4oCK4iJ
# bOs/M2SIZHp3RFR4SWr6uXHPYfR579LyRTocfg==
# SIG # End signature block
