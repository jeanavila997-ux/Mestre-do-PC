# ================================================================
# Inicia o launcher Node do Mestre do PC com o .env.local real deste
# install. Uso: powershell -NoProfile -File iniciar-launcher.ps1
# (sem janela de console; o node fica em foreground deste script).
# ================================================================
$ErrorActionPreference = "Stop"
$base = Split-Path -Parent $PSScriptRoot   # raiz do projeto (pasta acima de v10)

$envFile = Join-Path $base ".env.local"
if (Test-Path $envFile) {
    foreach ($linha in Get-Content $envFile -Encoding UTF8) {
        $l = $linha.Trim()
        if ($l.Length -eq 0 -or $l.StartsWith("#") -or -not $l.Contains("=")) { continue }
        $sep = $l.IndexOf("=")
        $chave = $l.Substring(0, $sep).Trim()
        $valor = $l.Substring($sep + 1).Trim().Trim('"', "'")
        if ($chave) { [Environment]::SetEnvironmentVariable($chave, $valor, "Process") }
    }
}

Set-Location (Join-Path $base "v10")
$proc = Start-Process -FilePath "node" -ArgumentList "launcher.js" `
    -WorkingDirectory (Get-Location) -WindowStyle Hidden -PassThru
Write-Output "launcher pid=$($proc.Id)"
Wait-Process -Id $proc.Id -ErrorAction SilentlyContinue
