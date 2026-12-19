# Publica v10/mobile/ no repositório jeanavila997-ux/mestre-do-pc-mobile.
# Sem -Push, apenas lista a origem. O token fica em $env:MOBILE_REPO_TOKEN.
param(
  [switch]$Push,
  [string]$RepoUrl = $(if ($env:MOBILE_REPO_URL) { $env:MOBILE_REPO_URL } else { "https://github.com/jeanavila997-ux/mestre-do-pc-mobile.git" }),
  [string]$Branch = $(if ($env:MOBILE_REPO_BRANCH) { $env:MOBILE_REPO_BRANCH } else { "main" })
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "v10\mobile"
if (-not (Test-Path $src)) {
  throw "Pasta não encontrada: $src"
}

Write-Host "Origem: $src"
Get-ChildItem -Path $src -Recurse -File | ForEach-Object {
  $_.FullName.Substring($src.Length).TrimStart('\', '/')
}

if (-not $Push) {
  Write-Host "Nada foi publicado. Rode com -Push para enviar a $RepoUrl (branch $Branch)."
  exit 0
}

if (-not $env:MOBILE_REPO_TOKEN) {
  Write-Warning "MOBILE_REPO_TOKEN não está configurado. A publicação em $RepoUrl foi ignorada."
  exit 0
}

$work = Join-Path ([System.IO.Path]::GetTempPath()) ("mestre-mobile-" + [guid]::NewGuid().ToString("n"))
$askpass = Join-Path ([System.IO.Path]::GetTempPath()) ("mestre-askpass-" + [guid]::NewGuid().ToString("n") + ".cmd")
New-Item -ItemType Directory -Path $work | Out-Null
@"
@echo off
echo %~1 | findstr /I "Username" >nul
if %errorlevel%==0 (
  echo x-access-token
) else (
  echo %MOBILE_REPO_TOKEN%
)
"@ | Set-Content -Path $askpass -Encoding ASCII

$env:GIT_ASKPASS = $askpass
$env:GIT_TERMINAL_PROMPT = "0"
$repo = Join-Path $work "repo"

try {
  $cloneLog = Join-Path $work "clone.err"
  & git clone --depth 1 --branch $Branch $RepoUrl $repo 2> $cloneLog
  if ($LASTEXITCODE -ne 0) {
    $log = Get-Content -Raw $cloneLog -ErrorAction SilentlyContinue
    if ($log -match "authentication|403|not found|could not read Username") {
      throw "Falha ao autenticar ou localizar $RepoUrl."
    }
    New-Item -ItemType Directory -Path $repo | Out-Null
    & git -C $repo init -b $Branch
    if ($LASTEXITCODE -ne 0) { throw "git init falhou" }
    & git -C $repo remote add origin $RepoUrl
  }

  & robocopy $src $repo /MIR /XD .git .github /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy falhou com código $LASTEXITCODE" }

  & git -C $repo add -A
  & git -C $repo diff --cached --quiet
  if ($LASTEXITCODE -eq 0) {
    Write-Host "O repositório mobile já está igual a v10/mobile/."
    exit 0
  }

  & git -C $repo -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -m "Sync Mestre Mobile V11 a partir de Mestre-do-PC-V10"
  if ($LASTEXITCODE -ne 0) { throw "git commit falhou" }
  & git -C $repo push origin "HEAD:${Branch}"
  if ($LASTEXITCODE -ne 0) { throw "git push falhou" }
  Write-Host "Publicado em $RepoUrl ($Branch)."
}
finally {
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
  Remove-Item -Force $askpass -ErrorAction SilentlyContinue
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUypMzF18LAludo8JLPqbyuPJM
# 1AmgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUswqayQzWsseSM8LObvoMCixuUDUwDQYJKoZI
# hvcNAQEBBQAEggEAi4A5XfoTazs656DQPsKingFXnzq9Q6sfLKoOBoY79fUC1nAk
# nUwV5BZXEeDVPQF5Yl4A86N+rZFLgvLUmXp3qf0mtraEwASKu2hDePoISzeFQ35p
# 6pm9m8bKACLtYVDAJxS42kW5TqcUBXjShZSVk0+jW3lrB1TyoDJtLGzuVOfCdRE/
# GR+yKxc3Aefkld5mY/r0vvL9P2hHO8xky4SU/Zwi9VGDF2OL7JgQbXlGLwyhRtx9
# TAOmPIVASU31SK/OpV99zlh94gVE3zAR1/s7uHfgvwM+Zumevpc6yEJzbngdkBIB
# SioAtBPK+jD+vVPumsFxFzrkI1T2Wo92zelIQQ==
# SIG # End signature block
