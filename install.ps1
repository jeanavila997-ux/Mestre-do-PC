# ================================================================
# Mestre do PC V10 - Instalador Automatizado
# ================================================================
# Instala Node.js (se ausente), dependencias do MCP, tarefa agendada,
# registra o MCP no Claude Desktop e cria atalhos.
#
# Uso:
#   pwsh -ExecutionPolicy Bypass -File install.ps1
#   pwsh -ExecutionPolicy Bypass -File install.ps1 -SkipNode -SkipModels -NoShortcuts
# ================================================================

param(
    [string] $InstallDir = $PSScriptRoot,
    [switch] $SkipNode,
    [switch] $SkipMcpConfig,
    [switch] $SkipModels,
    [switch] $NoShortcuts,
    [switch] $Quiet
)

$ErrorActionPreference = "Stop"

function Write-Step {
    param([string] $Message, [string] $Color = "Cyan")
    if (-not $Quiet) { Write-Host "[INSTALL] $Message" -ForegroundColor $Color }
}

function Write-Ok    { param([string] $m) if (-not $Quiet) { Write-Host "[ OK ] $m" -ForegroundColor Green } }
function Write-Warn2 { param([string] $m) if (-not $Quiet) { Write-Host "[WARN] $m" -ForegroundColor Yellow } }

# ---------------------------------------------------------------
# 0. Exige Administrador
# ---------------------------------------------------------------
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Warn2 "Reiniciando como Administrador..."
    # Prefere pwsh 7 (mesmo runtime documentado no cabecalho deste arquivo). O
    # Windows PowerShell 5.1 so le este script corretamente por causa do BOM UTF-8;
    # mantemos o fallback para maquinas que nao tenham pwsh instalado.
    $psExe = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
    if (-not $psExe) {
        $psExe = Join-Path $env:WINDIR "System32\WindowsPowerShell\v1.0\powershell.exe"
    }
    $elevationArgs = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -InstallDir `"$InstallDir`""
    foreach ($switchName in @("SkipNode", "SkipMcpConfig", "SkipModels", "NoShortcuts", "Quiet")) {
        if ((Get-Variable -Name $switchName -ValueOnly)) { $elevationArgs += " -$switchName" }
    }
    Start-Process $psExe -Verb RunAs -ArgumentList $elevationArgs
    exit
}

Write-Step "Diretorio de instalacao: $InstallDir"

# ---------------------------------------------------------------
# 1. Valida arquivos essenciais
# ---------------------------------------------------------------
$required = @(
    "v10\launcher.js",
    "scripts\Register-MestreTask.ps1",
    "scripts\admin-tools.ps1",
    "start-mestre.bat",
    "v10\start-v10.bat",
    "v10\index.html",
    "v10\allowed-operations.json",
    "mcp-server\package.json",
    "mcp-server\index.js"
)
foreach ($rel in $required) {
    $full = Join-Path $InstallDir $rel
    if (-not (Test-Path $full)) {
        Write-Error "Arquivo obrigatorio nao encontrado: $full"
        exit 1
    }
}
Write-Ok "Arquivos essenciais presentes."

# ---------------------------------------------------------------
# 2. Node.js (winget) - idempotente
# ---------------------------------------------------------------
if (-not $SkipNode) {
    Write-Step "Verificando Node.js..."
    $node = Get-Command node -ErrorAction SilentlyContinue
    if ($node) {
        $ver = & node --version
        Write-Ok "Node detectado: $ver"
    } else {
        Write-Warn2 "Node.js ausente. Instalando via winget..."
        $winget = Get-Command winget -ErrorAction SilentlyContinue
        if (-not $winget) {
            Write-Error "winget nao esta disponivel. Instale Node.js LTS manualmente de https://nodejs.org"
            exit 1
        }
        & winget install --id OpenJS.NodeJS.LTS --silent --accept-source-agreements --accept-package-agreements
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Falha ao instalar Node.js via winget (codigo $LASTEXITCODE)."
            exit 1
        }
        # Recarrega PATH para a sessao atual
        $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
                    [Environment]::GetEnvironmentVariable("Path", "User")
        Write-Ok "Node.js instalado."
    }
}

# ---------------------------------------------------------------
# 3. npm install no mcp-server
# ---------------------------------------------------------------
$mcpDir = Join-Path $InstallDir "mcp-server"
Write-Step "Instalando dependencias do mcp-server..."
Push-Location $mcpDir
try {
    & npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm install falhou (codigo $LASTEXITCODE)" }
    Write-Ok "Dependencias instaladas."
} finally {
    Pop-Location
}

# ---------------------------------------------------------------
# 3b. Ollama + modelos locais
# ---------------------------------------------------------------
$modelCatalogPath = Join-Path $InstallDir "v10\local-model-catalog.json"
$modelCatalog = $null
if (Test-Path -LiteralPath $modelCatalogPath) {
    try { $modelCatalog = Get-Content -LiteralPath $modelCatalogPath -Raw | ConvertFrom-Json }
    catch { Write-Warn2 "Catalogo de modelos locais invalido; a etapa de modelos sera ignorada." }
} else {
    Write-Warn2 "Catalogo de modelos ausente: $modelCatalogPath"
}

if (-not $SkipModels -and $modelCatalog) {
    Write-Step "Verificando Ollama..."
    $ollama = Get-Command ollama -ErrorAction SilentlyContinue
    if (-not $ollama -and -not $Quiet) {
        $winget = Get-Command winget -ErrorAction SilentlyContinue
        if ($winget) {
            Write-Host "Ollama é necessário para os modelos locais. A instalação virá pelo pacote winget Ollama.Ollama." -ForegroundColor Yellow
            $installOllama = Read-Host "Instalar Ollama agora? (S/n)"
            if ($installOllama.Trim() -notmatch '^(?i:n|nao|não)$') {
                & $winget.Source install --id Ollama.Ollama --exact --silent --accept-source-agreements --accept-package-agreements
                if ($LASTEXITCODE -ne 0) {
                    Write-Warn2 "winget não concluiu a instalação do Ollama (codigo $LASTEXITCODE)."
                } else {
                    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
                    $ollama = Get-Command ollama -ErrorAction SilentlyContinue
                    if (-not $ollama) {
                        $candidateExe = Join-Path $env:LOCALAPPDATA "Programs\Ollama\ollama.exe"
                        if (Test-Path -LiteralPath $candidateExe) { $ollama = Get-Item -LiteralPath $candidateExe }
                    }
                }
            }
        }
    }
    if ($ollama) {
        $ollamaExe = if ($ollama.Source) { $ollama.Source } else { $ollama.FullName }
        $ollamaVersionText = (& $ollamaExe -v 2>&1 | Select-Object -First 1 | Out-String).Trim()
        Write-Ok "Ollama detectado: $ollamaVersionText"

        $ollamaReady = $false
        for ($attempt = 0; $attempt -lt 8; $attempt++) {
            try {
                Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/version" -TimeoutSec 2 -ErrorAction Stop | Out-Null
                $ollamaReady = $true
                break
            } catch { Start-Sleep -Seconds 1 }
        }
        if (-not $ollamaReady) {
            Write-Step "Iniciando o serviço local do Ollama..."
            try { Start-Process -FilePath $ollamaExe -ArgumentList "serve" -WindowStyle Hidden | Out-Null } catch { Write-Warn2 "Não consegui iniciar ollama serve: $($_.Exception.Message)" }
            for ($attempt = 0; $attempt -lt 12; $attempt++) {
                try {
                    Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/version" -TimeoutSec 2 -ErrorAction Stop | Out-Null
                    $ollamaReady = $true
                    break
                } catch { Start-Sleep -Seconds 1 }
            }
        }
        if (-not $ollamaReady) {
            Write-Warn2 "Ollama não respondeu em 127.0.0.1:11434. Os pulls serão pulados; inicie ou atualize Ollama e use o seletor do chat depois."
        }

        function Get-InstalledOllamaModelNames {
            $names = [System.Collections.Generic.List[string]]::new()
            $lines = @(& $ollamaExe list 2>$null)
            foreach ($line in $lines | Select-Object -Skip 1) {
                $name = ([string]$line).Trim() -split '\s+', 2 | Select-Object -First 1
                if ($name -and $name -ne "NAME") { $names.Add($name) }
            }
            return $names.ToArray()
        }

        function Install-CatalogModel {
            param([Parameter(Mandatory)] $ModelInfo)
            $modelName = [string]$ModelInfo.model
            if ($modelName -notmatch '^[a-z0-9][a-z0-9._/-]*(?::[a-z0-9][a-z0-9._-]*)?$' -or $modelName -match ':cloud$') {
                Write-Warn2 "Modelo recusado pelo filtro local: $modelName"
                return $false
            }
            $minimumVersionText = [string]$ModelInfo.minimumOllamaVersion
            if (-not $minimumVersionText) { $minimumVersionText = "0.0.0" }
            $minimumVersion = [version]$minimumVersionText
            if ($minimumVersion -gt [version]"0.0.0") {
                $versionMatch = [regex]::Match($ollamaVersionText, '\d+\.\d+\.\d+')
                if (-not $versionMatch.Success -or [version]$versionMatch.Value -lt $minimumVersion) {
                    Write-Warn2 "$modelName requer Ollama $minimumVersion ou posterior; detectado: $ollamaVersionText. Atualize o Ollama para instalar este modelo."
                    return $false
                }
            }
            $installed = @(Get-InstalledOllamaModelNames)
            if ($installed -contains $modelName) {
                Write-Ok "Modelo ja instalado: $modelName"
                return $true
            }
            Write-Step "Baixando $modelName ($($ModelInfo.sizeLabel))..."
            $pullOutput = & $ollamaExe pull $modelName 2>&1
            $pullExit = $LASTEXITCODE
            $pullOutput | Out-Host
            if ($pullExit -ne 0) {
                Write-Warn2 "Falha ao baixar $modelName (codigo $pullExit). O Mestre pode instalar depois pelo seletor de modelos."
                return $false
            }
            Write-Ok "Modelo instalado: $modelName"
            return $true
        }

        if (-not $SkipModels -and $ollamaReady) {
            $defaultModel = $modelCatalog.models | Where-Object { $_.model -eq $modelCatalog.defaultChatModel } | Select-Object -First 1
            if ($defaultModel) {
                [void](Install-CatalogModel -ModelInfo $defaultModel)
            } else {
                Write-Warn2 "Modelo de chat padrao nao consta no catalogo; nenhum pull foi iniciado."
            }

            $optionalModels = @($modelCatalog.models | Where-Object { -not $_.installDuringSetup })
            if ($optionalModels.Count -gt 0 -and -not $Quiet) {
                Write-Host ""
                Write-Host "Modelos locais adicionais (opcionais):" -ForegroundColor Cyan
                for ($i = 0; $i -lt $optionalModels.Count; $i++) {
                    $m = $optionalModels[$i]
                    Write-Host ("  {0}. {1} — {2}; RAM recomendada: {3} GB" -f ($i + 1), $m.label, $m.sizeLabel, $m.minimumRamGb)
                }
                Write-Host "  Digite numeros separados por virgula; A instala todos; Enter pula." -ForegroundColor Gray
                $selection = Read-Host "Modelos adicionais"
                $chosenModels = @()
                if ($selection.Trim() -match '^(?i:a|todos|all)$') {
                    $chosenModels = $optionalModels
                } elseif ($selection.Trim()) {
                    $indexes = $selection -split '[,;\s]+' | Where-Object { $_ -match '^\d+$' } | ForEach-Object { [int]$_ - 1 } | Select-Object -Unique
                    foreach ($index in $indexes) {
                        if ($index -ge 0 -and $index -lt $optionalModels.Count) { $chosenModels += $optionalModels[$index] }
                    }
                }
                foreach ($modelInfo in $chosenModels) {
                    [void](Install-CatalogModel -ModelInfo $modelInfo)
                }
            }
        }

        if ($ollamaReady) {
            Write-Step "Conferindo modelos instalados (ollama list)..."
            & $ollamaExe list 2>&1 | Out-Host
            Write-Step "Estado de execucao e VRAM (ollama ps)..."
            & $ollamaExe ps 2>&1 | Out-Host
            Write-Ok "Catalogo restrito a modelos locais selecionados. Nenhum modelo cloud ou embedding foi baixado."
        }

    # ---------------------------------------------------------------
    # P0-P4 — Modelos Ollama para o Chat do Mestre (Fases 1-5)
    # ---------------------------------------------------------------
    Write-Step "Instalando modelos Ollama para o Chat do Mestre..."

    # P0 — Visão (desbloqueia Fase 5 do Ω; ~1,6 GB)
    Write-Step "Baixando P0 — qwen3-vl:2b (modelo visionado)..."
    & ollama pull qwen3-vl:2b 2>&1 | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Warn2 "Falha ao baixar qwen3-vl:2b. IA Vision indisponível."
    }

    # P1 — Roteador de intenção do Ω (Fase 1; ~0,8 GB)
    Write-Step "Baixando P1 — tev1:0.8b (router de intenção)..."
    & ollama pull tev1:0.8b 2>&1 | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Warn2 "Falha ao baixar tev1:0.8b. Router de intenção indisponível."
    }

    # P2 — Embedding melhor p/ pt-BR (~1,2 GB; exige REINDEXAR memória depois)
    Write-Step "Baixando P2 — bge-m3 (embedding pt-BR)..."
    & ollama pull bge-m3 2>&1 | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Warn2 "Falha ao baixar bge-m3. Embedding indisponível."
    } else {
        Write-Warn2 "⚠ P2 instalado! Lembre-se de REINDEXAR a memória após o restart do launcher."
    }

    # P3 — Agente de ferramentas (~2,5 GB — só SEM o 4b carregado, ou com offload)
    Write-Step "Baixando P3 — nemotron-3-nano:4b (agente de ferramentas)..."
    & ollama pull nemotron-3-nano:4b 2>&1 | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Warn2 "Falha ao baixar nemotron-3-nano:4b. Agente de ferramentas indisponível."
    }

    # P4 — Opcionais sob demanda
    Write-Step "P4 — Modelos opcionais (sob demanda):"

    # LFM3:1.7b - chamadas de tool rápidas (~1 GB)
    Write-Step "  Baixando LFM3:1.7b (chamadas de tool rápidas)..."
    & ollama pull lfm3:1.7b 2>&1 | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Warn2 "Falha ao baixar lfm3:1.7b. Tool calls rápidas indisponíveis."
    }

    # Deepseek-R1:7b - raciocínio pesado (~4,7 GB → RAM; lentidão esperada)
    Write-Step "  Baixando Deepseek-R1:7b (raciocínio pesado)..."
    & ollama pull deepseek-r1:7b 2>&1 | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Warn2 "Falha ao baixar deepseek-r1:7b. Raciocínio pesado indisponível."
    }

    # Jeanavila997/mestre-github-coder:latest - se trabalhar com repos
    Write-Step "  Baixando jeanavila997/mestre-github-coder:latest (repos git)..."
    & ollama pull jeanavila997/mestre-github-coder:latest 2>&1 | Out-Host
    if ($LASTEXITCODE -ne 0) {
        Write-Warn2 "Falha ao baixar jeanavila997/mestre-github-coder:latest. Trabalho com repos indisponível."
    }
    } else {
        Write-Warn2 "Ollama ausente. Instale pelo site oficial https://ollama.com/download e reabra o Mestre."
        Write-Warn2 "Depois, use o seletor de modelos do chat para baixar apenas os modelos locais que escolher."
    }
} elseif ($SkipModels) {
    Write-Step "Pulls de modelos ignorados por -SkipModels; o chat permite instalar modelos locais depois."
}

# ---------------------------------------------------------------
# 4a. Tarefa agendada do Launcher (Admin, AtLogon)
# ---------------------------------------------------------------
Write-Step "Registrando tarefa do Launcher (AtLogon, Admin)..."
$registerScript = Join-Path $InstallDir "scripts\Register-MestreTask.ps1"
& $registerScript -InstallDir $InstallDir -Quiet
# $? cobre Write-Error/throw do script chamado; $LASTEXITCODE cobre 'exit 1'.
# O Register-MestreTask.ps1 termina com 'exit 0' para o codigo nao herdar
# $LASTEXITCODE sujo de um nativo anterior (ex.: ollama pull que falhou).
if (-not $? -or $LASTEXITCODE -ne 0) { throw "Falha ao registrar tarefa do launcher." }
Write-Ok "Tarefa 'MestreDoPC_Admin_Launcher' registrada com trigger AtLogon."

# ---------------------------------------------------------------
# 4b. Tarefa de Startup (usuario, AtLogon, sem Admin)
#     Garante Ollama + pre-aquece o modelo local + re-sobe launcher se morreu
# ---------------------------------------------------------------
Write-Step "Registrando tarefa de startup (Ollama + modelo)..."
$startupScript = Join-Path $InstallDir "startup\MestreDoPC-Startup.ps1"
if (Test-Path $startupScript) {
    $psExe     = Join-Path $env:WINDIR "System32\WindowsPowerShell\v1.0\powershell.exe"
    $userId    = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $stAction  = New-ScheduledTaskAction `
                     -Execute  $psExe `
                     -Argument "-NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$startupScript`""
    $stTrigger = New-ScheduledTaskTrigger -AtLogon -User $userId
    $stPrincipal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited
    $stSettings = New-ScheduledTaskSettingsSet `
                     -AllowStartIfOnBatteries `
                     -DontStopIfGoingOnBatteries `
                     -StartWhenAvailable `
                     -MultipleInstances IgnoreNew `
                     -ExecutionTimeLimit (New-TimeSpan -Minutes 15)

    try { Unregister-ScheduledTask -TaskName "MestreDoPC_Startup" -Confirm:$false -ErrorAction SilentlyContinue | Out-Null } catch {}
    Register-ScheduledTask `
        -TaskName  "MestreDoPC_Startup" `
        -Action    $stAction   `
        -Trigger   $stTrigger  `
        -Principal $stPrincipal `
        -Settings  $stSettings  `
        -Force | Out-Null
    Write-Ok "Tarefa 'MestreDoPC_Startup' registrada com trigger AtLogon."
} else {
    Write-Warn2 "startup\MestreDoPC-Startup.ps1 nao encontrado — tarefa de startup pulada."
}

# ---------------------------------------------------------------
# 5. Registro MCP — prioriza Claude Code (CLI) e cai para Claude Desktop
# ---------------------------------------------------------------
if (-not $SkipMcpConfig) {
    Write-Step "Registrando MCP..."

    # Caminho 1: Claude Code CLI (se disponivel) -> ~/.claude.json
    $claudeCli = Get-Command claude -ErrorAction SilentlyContinue
    if ($claudeCli) {
        $indexJsCli = (Join-Path $InstallDir "mcp-server\index.js")
        try {
            & claude mcp remove mestre_do_pc --scope user 2>$null | Out-Null
            & claude mcp add mestre_do_pc --scope user --env "MESTRE_PROJETO_PATH=$InstallDir" -- node $indexJsCli
            if ($LASTEXITCODE -eq 0) {
                Write-Ok "MCP 'mestre_do_pc' registrado no Claude Code (~/.claude.json)."
            }
        } catch {
            Write-Warn2 "Claude CLI presente mas falhou: $($_.Exception.Message)"
        }
    }

    Write-Step "Configurando MCP no Claude Desktop (fallback)..."
    $claudeCfgDir  = Join-Path $env:APPDATA "Claude"
    $claudeCfgFile = Join-Path $claudeCfgDir "claude_desktop_config.json"

    if (-not (Test-Path $claudeCfgDir)) {
        New-Item -ItemType Directory -Path $claudeCfgDir -Force | Out-Null
    }

    # Converte PSCustomObject (saida de ConvertFrom-Json em PS 5.1) em hashtable recursivo.
    function ConvertTo-HashtableDeep {
        param($obj)
        if ($null -eq $obj) { return $null }
        if ($obj -is [System.Collections.IDictionary]) { return $obj }
        if ($obj -is [System.Management.Automation.PSCustomObject]) {
            $h = [ordered]@{}
            foreach ($p in $obj.PSObject.Properties) {
                $h[$p.Name] = ConvertTo-HashtableDeep $p.Value
            }
            return $h
        }
        if ($obj -is [System.Collections.IEnumerable] -and -not ($obj -is [string])) {
            return @($obj | ForEach-Object { ConvertTo-HashtableDeep $_ })
        }
        return $obj
    }

    $cfg = [ordered]@{}
    if (Test-Path $claudeCfgFile) {
        try {
            $raw = Get-Content $claudeCfgFile -Raw -ErrorAction Stop
            if ($raw.Trim().Length -gt 0) {
                $parsed = $raw | ConvertFrom-Json -ErrorAction Stop
                $cfg = ConvertTo-HashtableDeep $parsed
                if (-not ($cfg -is [System.Collections.IDictionary])) { $cfg = [ordered]@{} }
            }
        } catch {
            Write-Warn2 "Config atual invalido. Fazendo backup em claude_desktop_config.json.bak"
            Copy-Item $claudeCfgFile "$claudeCfgFile.bak" -Force
            $cfg = [ordered]@{}
        }
    }

    if (-not $cfg.Contains("mcpServers")) { $cfg["mcpServers"] = [ordered]@{} }
    if (-not ($cfg["mcpServers"] -is [System.Collections.IDictionary])) {
        $cfg["mcpServers"] = [ordered]@{}
    }

    $indexJs = (Join-Path $InstallDir "mcp-server\index.js")
    $cfg["mcpServers"]["mestre_do_pc"] = [ordered]@{
        command = "node"
        args    = @($indexJs)
        env     = [ordered]@{ MESTRE_PROJETO_PATH = $InstallDir }
    }

    ($cfg | ConvertTo-Json -Depth 10) | Set-Content -Path $claudeCfgFile -Encoding UTF8
    Write-Ok "MCP 'mestre_do_pc' registrado em $claudeCfgFile"
}

# ---------------------------------------------------------------
# 6. Atalhos (Desktop + Menu Iniciar)
# Só .lnk. Código, ícones e runtime ficam em $InstallDir (pasta completa).
# Não copiar arquivos do projeto para a Área de Trabalho.
# ---------------------------------------------------------------
if (-not $NoShortcuts) {
    Write-Step "Criando atalhos (somente .lnk; pasta completa permanece em $InstallDir)..."
    $startScript = Join-Path $InstallDir "start-mestre-v10.ps1"
    $startBat    = Join-Path $InstallDir "v10\start-v10.bat"
    $iconPath    = Join-Path $InstallDir "icon.ico"

    if (-not (Test-Path $startScript)) {
        throw "Script de ativacao nao encontrado: $startScript"
    }

    # Shell dos atalhos: pwsh 7 quando existir, senao Windows PowerShell.
    # (Mesmo padrao da auto-elevacao do topo do script; sem isso o atalho
    # ficaria apontando para pwsh.exe que pode nao estar instalado.)
    $shortcutShell = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
    if (-not $shortcutShell) {
        $shortcutShell = Join-Path $env:WINDIR "System32\WindowsPowerShell\v1.0\powershell.exe"
    }

    $wsh = New-Object -ComObject WScript.Shell

    # Atalho do Desktop: ativa tudo (Ollama + Launcher + navegador)
    $desktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "Mestre do PC V10.lnk"
    $s1 = $wsh.CreateShortcut($desktopLnk)
    $s1.TargetPath       = $shortcutShell
    $s1.Arguments        = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`""
    $s1.WorkingDirectory = $InstallDir
    if (Test-Path $iconPath) { $s1.IconLocation = $iconPath }
    $s1.Description      = "Ativa o Mestre do PC V10 (Ollama, Launcher e interface web)"
    $s1.Save()

    # Atalho do Menu Iniciar: modo alternativo (bootstrap via batch)
    $programsLnk = Join-Path ([Environment]::GetFolderPath("Programs")) "Mestre do PC V10.lnk"
    $s2 = $wsh.CreateShortcut($programsLnk)
    $s2.TargetPath       = $startBat
    $s2.WorkingDirectory = Join-Path $InstallDir "v10"
    if (Test-Path $iconPath) { $s2.IconLocation = $iconPath }
    $s2.Description      = "Mestre do PC V10 - Bootstrap"
    $s2.Save()

    Write-Ok "Atalhos criados (Desktop + Menu Iniciar)."
}

# ---------------------------------------------------------------
# 7. Health-check: aciona launcher e faz GET /ping
# ---------------------------------------------------------------
Write-Step "Health-check..."
try {
    Start-ScheduledTask -TaskName "MestreDoPC_Admin_Launcher" -ErrorAction Stop
} catch {
    Write-Warn2 "Nao foi possivel disparar a tarefa agendada automaticamente."
}

$ok = $false
for ($i = 0; $i -lt 20; $i++) {
    try {
        $r = Invoke-RestMethod -Uri "http://127.0.0.1:7777/ping" -TimeoutSec 2 -ErrorAction Stop
        if ($r.status -eq "ok") { $ok = $true; break }
    } catch { }
    Start-Sleep -Seconds 1
}

if ($ok) {
    Write-Ok "Launcher respondendo em http://127.0.0.1:7777"
} else {
    Write-Warn2 "Launcher nao respondeu em 20s. Verifique manualmente rodando v10\start-v10.bat"
}

Write-Host ""
Write-Host "==================================================" -ForegroundColor Green
Write-Host " INSTALACAO CONCLUIDA" -ForegroundColor Green
Write-Host "==================================================" -ForegroundColor Green
Write-Host " * Reinicie o Claude Desktop para carregar o MCP." -ForegroundColor Gray
Write-Host " * Abra 'Mestre do PC' pelo atalho do Desktop."    -ForegroundColor Gray
Write-Host ""

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUL+RYBxwZr6vIl5HmV4N8RXgf
# OSygggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUOBQI/O+fz03OSyaA9V1lv/40c8kwDQYJKoZI
# hvcNAQEBBQAEggEAAI93ncWJyjviBzlq88YLPuOHdyipyI/YZfkMSuWLSlai1jkL
# yNih+F3Uddg7p5J2GSr5EllTTuf921DTS3koGvtrdWkZCwFevrto6qwFeL6mwUVj
# LeUG3ARIGLp7gzYGQXtbLCd/rKGFnx3WfjMmgaNDJuvqXEeJZknkKnXi+ZBH+5Nb
# nimLBL/d2Cqjw8CBZI0qZWVuHih2c9RduG6p7DlGbGwwYDjB595FLAb6bEtt0HmZ
# a1VyoL4VGg+EKnMjyqwXWdcLrSvBQqbcST6rnqTra/odLnkFUvTBmKr7vC7ebC2J
# VTcKlnNSHdb7ZNgxppMK3NdD5ZTmDHcQ8FvRbw==
# SIG # End signature block
