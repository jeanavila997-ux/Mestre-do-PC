#!/usr/bin/env pwsh
# Wrapper do monitor de marca para a tarefa agendada.
# Roda uma execução, acrescenta o resultado em logs/brand-monitor.log e repassa o exit code.

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

$repoRoot = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $repoRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'brand-monitor.log'

# Rotação simples: mantém o log abaixo de ~1 MB.
if ((Test-Path -LiteralPath $log) -and (Get-Item -LiteralPath $log).Length -gt 1MB) {
  Move-Item -LiteralPath $log -Destination ($log + '.old') -Force -ErrorAction SilentlyContinue
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = Join-Path $env:ProgramFiles 'nodejs\node.exe' }
if (-not (Test-Path -LiteralPath $node)) {
  Add-Content -LiteralPath $log -Value ('[{0}] node não encontrado' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz')) -Encoding utf8
  exit 1
}

$script = Join-Path $PSScriptRoot 'brand-monitor.mjs'
$output = & $node $script run --quiet 2>&1
$code = $LASTEXITCODE
$line = '[{0}] exit={1} {2}' -f (Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz'), $code, (($output | Out-String).Trim() -replace '\r?\n', ' | ')
Add-Content -LiteralPath $log -Value $line -Encoding utf8
exit $code
