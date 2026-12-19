# ================================================================
# Mestre do PC V10 - Ativador (atalho do Desktop) - redirecionador
# ================================================================
# Fluxo novo (sem console, janela app via Edge):
#   abre o v10\abre-mestre.vbs, que roda v10\abre-mestre.ps1 oculto.
# O antigo ativador completo (Ollama + launcher + browser) foi
# substituido: o bootstrap vivo hoje e v10\abre-mestre.ps1, que
# garante o launcher (tarefa agendada ou node oculto) e abre a
# janela em modo --app.
# ================================================================

$ErrorActionPreference = "SilentlyContinue"

$vbs = Join-Path $PSScriptRoot "v10\abre-mestre.vbs"
$wscript = Join-Path $env:WINDIR "System32\wscript.exe"

if (Test-Path $vbs) {
    Start-Process -FilePath $wscript -ArgumentList ('"' + $vbs + '"') -WindowStyle Hidden | Out-Null
    exit 0
}

# Fallback de compatibilidade: bootstrap legado se o vbs sumir.
Start-Process -FilePath (Join-Path $PSScriptRoot "v10\start-v10.bat") -WindowStyle Minimized | Out-Null
exit 1
