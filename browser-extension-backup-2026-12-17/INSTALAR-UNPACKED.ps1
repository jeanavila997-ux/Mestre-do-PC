#Requires -Version 7
<#
.SYNOPSIS
  Prepara a instalação unpacked da extensão Mestre do PC no Edge/Chrome.

.DESCRIPTION
  O Windows não deixa um script instalar extensão unpacked em silêncio
  (política de loja). Este script copia o caminho, abre as páginas de
  extensões e mostra o passo a passo.
#>
$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot
Set-Clipboard -Value $dir
Start-Process $dir

$edge = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"

if ($edge) { Start-Process -FilePath $edge -ArgumentList 'edge://extensions' }
if (Test-Path $chrome) { Start-Process -FilePath $chrome -ArgumentList 'chrome://extensions' }

Write-Host ""
Write-Host "Caminho copiado:" -ForegroundColor Cyan
Write-Host $dir
Write-Host ""
Write-Host "1. Ative 'Modo do desenvolvedor'"
Write-Host "2. Clique em 'Carregar sem compactação'"
Write-Host "3. Cole o caminho da pasta (Ctrl+V)"
Write-Host "4. O ID sera sempre akdcecciainogmcpknhdfhnlhobbinbc (fixado pelo 'key' do manifest)"
Write-Host "5. No launcher NAO precisa configurar origem: esse ID ja entra na allowlist automatica"
Write-Host "6. Na extensao: Configuracoes -> cole o token do painel (card 'Extensao do Navegador')"
Write-Host "   Firefox: adicione moz-extension://<uuid> em v10\data\extension-origins.json"
Write-Host ""
Write-Host "ZIP pronto para enviar: dist\mestre-do-pc-extension-chrome-v*.zip"
