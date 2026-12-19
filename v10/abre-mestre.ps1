# ================================================================
# Mestre do PC V10 - Abrir em modo APP (janela, sem aba de browser)
# Chamado por abre-mestre.vbs (janela 0 => totalmente oculto).
# ================================================================
$ErrorActionPreference = "SilentlyContinue"

$InstallDir = Split-Path -Parent $PSScriptRoot
$PingUrl    = "http://127.0.0.1:7777/ping"
$AppUrl     = "http://127.0.0.1:7777/"
$TaskName   = "MestreDoPC_Admin_Launcher"
$LogFile    = Join-Path $InstallDir "logs\shortcut.log"

function Write-Log([string]$msg, [string]$level = "INFO") {
    $line = "[{0}] [{1}] {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $level, $msg
    try { Add-Content -Path $LogFile -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue } catch {}
}

function Test-Health {
    try {
        $r = Invoke-RestMethod -Uri $PingUrl -TimeoutSec 2 -ErrorAction Stop
        return ($r.status -eq "ok")
    } catch { return $false }
}

if (-not (Test-Health)) {
    Write-Log "Launcher offline. Disparando tarefa agendada '$TaskName'..."
    schtasks /Run /TN $TaskName | Out-Null
    $ok = $false
    for ($i = 0; $i -lt 25; $i++) {
        if (Test-Health) { $ok = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ok) {
        # Fallback: iniciar o launcher node diretamente, sem janela.
        Write-Log "Tarefa nao respondeu. Iniciando node launcher.js oculto (fallback)."
        Start-Process -FilePath "node" -ArgumentList "launcher.js" `
            -WorkingDirectory (Join-Path $InstallDir "v10") `
            -WindowStyle Hidden | Out-Null
        $ok = $false
        for ($i = 0; $i -lt 25; $i++) {
            if (Test-Health) { $ok = $true; break }
            Start-Sleep -Seconds 1
        }
    }
    if ($ok) { Write-Log "Launcher saudavel." -level "OK" } else { Write-Log "Launcher NAO subiu." -level "ERRO" }
}

# Janela de app: sem barra de endereco, sem abas, propria na barra de tarefas.
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "C:\Program Files\Google\Chrome\Application\chrome.exe" }
Start-Process -FilePath $edge -ArgumentList @("--app=$AppUrl", "--window-size=1280,900") | Out-Null
Write-Log "Janela app aberta via $edge." -level "OK"
