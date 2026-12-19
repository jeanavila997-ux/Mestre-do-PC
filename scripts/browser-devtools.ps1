#Requires -Version 7
<#
.SYNOPSIS
  Comandos de navegador do Mestre do PC: speedtest, DevTools, memória, abas, CDP.

.DESCRIPTION
  Sempre usa 127.0.0.1 (nunca localhost). CDP padrão na porta 9222 (Edge isolado).
  Analogia: o script é o painel da oficina — mede, lista e só fecha o que for sucata.

.EXAMPLE
  pwsh -NoProfile -File .\scripts\browser-devtools.ps1 -Action memoria-processos
#>
param(
  [Parameter(Mandatory)]
  [ValidateSet(
    'speedtest-mini',
    'open-speedtest',
    'config-devtools',
    'open-devtools-pages',
    'memoria-processos',
    'memoria-virtual',
    'melhorar-velocidade',
    'listar-abas',
    'fechar-abas-descartaveis',
    'analisar-devtools',
    'iniciar-edge-cdp',
    'abrir-extensao-pasta',
    'inventario-extensoes',
    'auditoria-exposicao',
    'auditoria-extensoes-risco',
    'enviar-f12',
    'abrir-onenote'
  )]
  [string] $Action,

  [int] $CdpPort = 9222
)

$ErrorActionPreference = 'Continue'
$cdp = "http://127.0.0.1:$CdpPort"

function Get-CdpJson {
  param([string] $Path = '/json')
  try {
    return Invoke-RestMethod -Uri ($cdp + $Path) -TimeoutSec 3
  } catch {
    return $null
  }
}

function Get-BrowserProcs {
  Get-Process -Name chrome, msedge, msedgewebview2, firefox, brave -ErrorAction SilentlyContinue
}

function Write-Section([string] $Title) {
  Write-Host ""
  Write-Host "===== $Title =====" -ForegroundColor Cyan
}

function Get-ProjectRoot {
  if ($env:MESTRE_PROJETO_PATH -and (Test-Path -LiteralPath $env:MESTRE_PROJETO_PATH)) {
    return $env:MESTRE_PROJETO_PATH
  }
  $here = Split-Path -Parent $PSCommandPath
  return (Split-Path -Parent $here)
}

switch ($Action) {
  'speedtest-mini' {
    Write-Section 'Speedtest mini (Cloudflare + GitHub, sem Tele2)'
    $targets = @(
      @{ Name = 'Cloudflare 2MB'; Url = 'https://speed.cloudflare.com/__down?bytes=2000000'; Bytes = 2000000 }
      @{ Name = 'GitHub gitignore zip'; Url = 'https://github.com/github/gitignore/archive/refs/heads/main.zip'; Bytes = 0 }
    )
    foreach ($t in $targets) {
      $tmp = Join-Path $env:TEMP ("mestre-speed-" + [guid]::NewGuid().ToString('N') + '.bin')
      try {
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        Invoke-WebRequest -Uri $t.Url -OutFile $tmp -UseBasicParsing -TimeoutSec 45
        $sw.Stop()
        $len = (Get-Item -LiteralPath $tmp).Length
        $sec = [math]::Max($sw.Elapsed.TotalSeconds, 0.001)
        $mbps = [math]::Round((($len / 1MB) * 8) / $sec, 2)
        Write-Host ("{0}: {1:N2} MB em {2:N2}s → ~{3} Mbps" -f $t.Name, ($len / 1MB), $sec, $mbps) -ForegroundColor Green
      } catch {
        Write-Host ("{0}: falhou — {1}" -f $t.Name, $_.Exception.Message) -ForegroundColor Yellow
      } finally {
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
      }
    }
    Write-Host "Dica: para o teste visual no navegador, rode open-speedtest (fast.com + Cloudflare)." -ForegroundColor DarkGray
  }

  'open-speedtest' {
    Write-Section 'Abrir testes visuais no navegador'
    $urls = @(
      'https://fast.com',
      'https://speed.cloudflare.com'
    )
    foreach ($u in $urls) {
      Start-Process $u
      Write-Host "Aberto: $u" -ForegroundColor Green
    }
  }

  'config-devtools' {
    Write-Section 'Configuração DevTools / CDP'
    Write-Host "Porta CDP esperada: $cdp (loopback IPv4)"
    $ver = Get-CdpJson -Path '/json/version'
    if ($ver) {
      Write-Host "CDP ATIVO" -ForegroundColor Green
      Write-Host ("Browser: {0}" -f $ver.Browser)
      Write-Host ("webSocketDebuggerUrl: {0}" -f $ver.webSocketDebuggerUrl)
    } else {
      Write-Host "CDP offline nesta porta." -ForegroundColor Yellow
      Write-Host "Para ligar um Edge isolado com DevTools Protocol:"
      Write-Host "  pwsh -NoProfile -File (Join-Path `$env:MESTRE_PROJETO_PATH 'scripts\start-edge-cdp.ps1')"
    }
    Write-Host ""
    Write-Host "Atalhos úteis no Edge/Chrome (abra pelo menu ou Ctrl+Shift+I):"
    Write-Host "  F12                  → DevTools"
    Write-Host "  Ctrl+Shift+P         → Command Menu"
    Write-Host "  Ctrl+Shift+J         → Console"
    Write-Host "  Ctrl+Shift+C         → Inspecionar"
    Write-Host "  Performance / Memory → gravar CPU e heap"
    Write-Host ""
    Write-Host "Flags (só leitura — você confirma no navegador):"
    Write-Host "  edge://flags  ou  chrome://flags"
    Write-Host "  edge://gpu    → aceleração de hardware"
    Write-Host "  edge://discards → abas elegíveis para descarte"
  }

  'open-devtools-pages' {
    Write-Section 'Abrir páginas internas de DevTools'
    $edge = @(
      "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
      "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    $chrome = @(
      "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
      "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    $pages = @('edge://gpu', 'edge://discards', 'edge://system', 'edge://memory-redirect')
    if ($edge) {
      foreach ($p in $pages) { Start-Process -FilePath $edge -ArgumentList $p }
      Write-Host "Edge: gpu / discards / system / memory" -ForegroundColor Green
    }
    if ($chrome) {
      foreach ($p in @('chrome://gpu', 'chrome://discards', 'chrome://system')) {
        Start-Process -FilePath $chrome -ArgumentList $p
      }
      Write-Host "Chrome: gpu / discards / system" -ForegroundColor Green
    }
    if (-not $edge -and -not $chrome) {
      Write-Host "Nenhum Edge/Chrome encontrado." -ForegroundColor Yellow
    }
  }

  'memoria-processos' {
    Write-Section 'Memória dos navegadores (Working Set)'
    $procs = Get-BrowserProcs
    if (-not $procs) {
      Write-Host "Nenhum processo de navegador em execução." -ForegroundColor Yellow
      break
    }
    $groups = $procs | Group-Object Name
    foreach ($g in $groups) {
      $ws = [math]::Round((($g.Group | Measure-Object WorkingSet64 -Sum).Sum) / 1MB, 0)
      $pm = [math]::Round((($g.Group | Measure-Object PagedMemorySize64 -Sum).Sum) / 1MB, 0)
      Write-Host ("{0,-18} {1,3} procs  WS={2,5} MB  Commit~{3,5} MB" -f $g.Name, $g.Count, $ws, $pm)
    }
    $totalWs = [math]::Round((($procs | Measure-Object WorkingSet64 -Sum).Sum) / 1MB, 0)
    Write-Host ("TOTAL navegadores: {0} MB" -f $totalWs) -ForegroundColor Cyan
  }

  'memoria-virtual' {
    Write-Section 'Memória virtual (sistema + navegador)'
    $os = Get-CimInstance Win32_OperatingSystem
    $ramTotal = [math]::Round($os.TotalVisibleMemorySize / 1MB, 2)
    $ramFree = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
    $commitLimit = [math]::Round($os.TotalVirtualMemorySize / 1MB, 2)
    $commitFree = [math]::Round($os.FreeVirtualMemory / 1MB, 2)
    Write-Host ("RAM física: {0} GB usados de {1} GB ({2} GB livres)" -f ([math]::Round($ramTotal - $ramFree, 2)), $ramTotal, $ramFree)
    Write-Host ("Commit (RAM+pagefile): {0} GB usados de {1} GB" -f ([math]::Round($commitLimit - $commitFree, 2)), $commitLimit)
    Get-CimInstance Win32_PageFileUsage | ForEach-Object {
      Write-Host ("Pagefile {0}: alocado {1} MB · em uso {2} MB · pico {3} MB" -f $_.Name, $_.AllocatedBaseSize, $_.CurrentUsage, $_.PeakUsage)
    }
    $comp = Get-Process -Name 'Memory Compression' -ErrorAction SilentlyContinue
    if ($comp) {
      Write-Host ("Memory Compression: {0} MB (Windows espremendo RAM)" -f [math]::Round($comp.WorkingSet64 / 1MB, 0)) -ForegroundColor Yellow
    }
    Write-Host ""
    Write-Host "No navegador, memória virtual = processos por aba (renderer) + GPU + extensão."
    Write-Host "Use a extensão do Mestre (botão Memória das abas) ou edge://discards para ver abas pesadas."
  }

  'melhorar-velocidade' {
    Write-Section 'Melhorar velocidade do navegador (passos seguros)'
    ipconfig /flushdns | Out-Null
    Write-Host "Cache DNS limpo." -ForegroundColor Green
    $names = @(Get-BrowserProcs | Select-Object -ExpandProperty Name -Unique)
    if ($names -contains 'chrome' -and $names -contains 'msedge') {
      Write-Host "Chrome e Edge estão abertos juntos — feche um deles para liberar RAM." -ForegroundColor Yellow
    }
    $edgeCount = @(Get-Process -Name msedge -ErrorAction SilentlyContinue).Count
    $chromeCount = @(Get-Process -Name chrome -ErrorAction SilentlyContinue).Count
    Write-Host ("Processos Edge={0} Chrome={1}" -f $edgeCount, $chromeCount)
    Write-Host "Próximos passos manuais (não forço):"
    Write-Host "  1) Extensão Mestre → Fechar abas descartáveis / duplicadas"
    Write-Host "  2) edge://discards → Discard"
    Write-Host "  3) NVIDIA Overlay / PC Manager se a RAM continuar apertada"
    Write-Host "Este comando NÃO mata o navegador inteiro (isso já existe em Encerrar Todos Edge/Chrome)."
  }

  'listar-abas' {
    Write-Section "Abas via CDP $cdp"
    $tabs = Get-CdpJson -Path '/json'
    if (-not $tabs) {
      Write-Host "CDP offline. Rode iniciar-edge-cdp ou abra o Edge/Chrome com --remote-debugging-port=$CdpPort." -ForegroundColor Yellow
      Write-Host "Sem CDP, use a extensão do Mestre (precisa da permissão tabs) para listar abas do perfil do dia a dia."
      break
    }
    $pages = @($tabs | Where-Object { $_.type -eq 'page' })
    Write-Host ("{0} aba(s) tipo page:" -f $pages.Count)
    $i = 1
    foreach ($p in $pages) {
      Write-Host ("{0,3}. [{1}] {2}" -f $i, $p.id, ($p.title -replace '\s+', ' '))
      Write-Host ("     {0}" -f $p.url) -ForegroundColor DarkGray
      $i++
    }
  }

  'fechar-abas-descartaveis' {
    Write-Section 'Fechar abas sucata via CDP (newtab / about:blank)'
    $tabs = Get-CdpJson -Path '/json'
    if (-not $tabs) {
      Write-Host "CDP offline — não fecho abas do perfil principal sem a extensão." -ForegroundColor Yellow
      Write-Host "Instale a extensão (pasta browser-extension) e use o botão Fechar abas descartáveis."
      break
    }
    $junk = @($tabs | Where-Object {
      $_.type -eq 'page' -and (
        $_.url -match '^(about:blank|chrome://newtab|edge://newtab|chrome://new-tab-page)' -or
        [string]::IsNullOrWhiteSpace($_.title)
      )
    })
    if ($junk.Count -eq 0) {
      Write-Host "Nenhuma aba sucata (newtab/blank) neste CDP." -ForegroundColor Green
      break
    }
    foreach ($t in $junk) {
      try {
        Invoke-RestMethod -Uri ($cdp + '/json/close/' + $t.id) -TimeoutSec 3 | Out-Null
        Write-Host ("Fechou: {0}" -f $t.url) -ForegroundColor Green
      } catch {
        Write-Host ("Falhou {0}: {1}" -f $t.id, $_.Exception.Message) -ForegroundColor Yellow
      }
    }
  }

  'analisar-devtools' {
    Write-Section 'Análise DevTools (CDP)'
    $ver = Get-CdpJson -Path '/json/version'
    $tabs = Get-CdpJson -Path '/json'
    if (-not $ver) {
      Write-Host "CDP offline em $cdp." -ForegroundColor Yellow
      Write-Host "Checklist sem CDP:"
      Write-Host "  - F12 na aba pesada → Performance → Record 3s"
      Write-Host "  - Memory → Take heap snapshot se a aba cresce sem parar"
      Write-Host "  - Network → Disable cache + recarregar para ver LCP"
      break
    }
    Write-Host ("Browser: {0}" -f $ver.Browser)
    Write-Host ("Protocol: {0}" -f $ver.'Protocol-Version')
    $pages = @($tabs | Where-Object { $_.type -eq 'page' })
    $iframes = @($tabs | Where-Object { $_.type -eq 'iframe' })
    $workers = @($tabs | Where-Object { $_.type -match 'worker' })
    Write-Host ("Alvos: pages={0} iframes={1} workers={2} total={3}" -f $pages.Count, $iframes.Count, $workers.Count, @($tabs).Count)
    Write-Host "Abas com WebSocket (DevTools já anexado):"
    foreach ($p in $pages) {
      $ws = if ($p.webSocketDebuggerUrl) { 'sim' } else { 'nao' }
      Write-Host ("  [{0}] ws={1}  {2}" -f $p.id, $ws, $p.url)
    }
  }

  'iniciar-edge-cdp' {
    Write-Section 'Iniciar Edge com CDP'
    $script = Join-Path (Get-ProjectRoot) 'scripts\start-edge-cdp.ps1'
    if (-not (Test-Path -LiteralPath $script)) {
      Write-Host "Arquivo não encontrado: $script" -ForegroundColor Red
      exit 1
    }
    & $script -Port $CdpPort
  }

  'abrir-extensao-pasta' {
    Write-Section 'Pasta da extensão (carregar sem compactação)'
    $dir = Join-Path (Get-ProjectRoot) 'browser-extension'
    if (-not (Test-Path -LiteralPath $dir)) {
      Write-Host "Pasta não encontrada: $dir" -ForegroundColor Red
      exit 1
    }
    Set-Clipboard -Value $dir
    Start-Process $dir
    $edge = @(
      "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
      "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($edge) {
      Start-Process -FilePath $edge -ArgumentList 'edge://extensions'
    }
    $chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
    if (Test-Path $chrome) {
      Start-Process -FilePath $chrome -ArgumentList 'chrome://extensions'
    }
    Write-Host "Caminho copiado para a área de transferência:"
    Write-Host $dir -ForegroundColor Green
    Write-Host "1) Ative Modo do desenvolvedor"
    Write-Host "2) Carregar sem compactação → cole o caminho"
    Write-Host "3) Copie o ID da extensão e configure MESTRE_EXTENSION_ORIGINS + token"
  }

  'enviar-f12' {
    # Pedido da extensão: aperta F12 só se a janela em foco for um navegador.
    Start-Sleep -Milliseconds 900
    if (-not ('MestreFg.Win' -as [type])) {
      Add-Type -Namespace MestreFg -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint pid);
'@
    }
    $fgPid = [uint32]0
    [void][MestreFg.Win]::GetWindowThreadProcessId([MestreFg.Win]::GetForegroundWindow(), [ref]$fgPid)
    $nome = (Get-Process -Id $fgPid -ErrorAction SilentlyContinue).ProcessName
    if ($nome -notin @('msedge', 'chrome', 'firefox', 'brave', 'opera', 'vivaldi')) {
      Write-Host "Janela em foco: '$nome'. F12 não enviado (só envio para navegador)." -ForegroundColor Yellow
      exit 1
    }
    (New-Object -ComObject WScript.Shell).SendKeys('{F12}')
    Write-Host "F12 enviado para $nome." -ForegroundColor Green
  }

  'abrir-onenote' {
    Write-Section 'Abrir OneNote'
    $app = Get-StartApps -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^OneNote' } | Select-Object -First 1
    if ($app) {
      Start-Process "shell:AppsFolder\$($app.AppID)"
      Write-Host "Aberto: $($app.Name)" -ForegroundColor Green
    } elseif (Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\onenote') {
      Start-Process 'onenote:'
      Write-Host 'Aberto pelo protocolo onenote:' -ForegroundColor Green
    } else {
      Start-Process 'https://www.onenote.com/notebooks'
      Write-Host 'App do OneNote não encontrado; aberto na web.' -ForegroundColor Yellow
    }
  }

  'inventario-extensoes' {
    Write-Section 'Inventário de extensões (Chromium: Chrome/Edge/Brave)'
    $navegadores = @(
      @{ Nome = 'Chrome'; Raiz = (Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data') },
      @{ Nome = 'Edge';   Raiz = (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\User Data') },
      @{ Nome = 'Brave';  Raiz = (Join-Path $env:LOCALAPPDATA 'BraveSoftware\Brave-Browser\User Data') }
    ) | Where-Object { $_.Raiz -and (Test-Path -LiteralPath $_.Raiz) }

    if (-not $navegadores -or @($navegadores).Count -eq 0) {
      Write-Host 'Nenhum perfil Chromium (Chrome/Edge/Brave) encontrado.' -ForegroundColor Yellow
      return
    }

    $total = 0
    foreach ($nav in $navegadores) {
      $perfis = @(Get-ChildItem -LiteralPath $nav.Raiz -Directory -ErrorAction SilentlyContinue |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'Preferences') })
      foreach ($perfil in $perfis) {
        $dirExt = Join-Path $perfil.FullName 'Extensions'
        if (-not (Test-Path -LiteralPath $dirExt)) { continue }
        foreach ($dirId in @(Get-ChildItem -LiteralPath $dirExt -Directory -ErrorAction SilentlyContinue)) {
          $dirVer = Get-ChildItem -LiteralPath $dirId.FullName -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending | Select-Object -First 1
          if (-not $dirVer) { continue }

          $manifest = $null
          try { $manifest = Get-Content -LiteralPath (Join-Path $dirVer.FullName 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json } catch { }

          $nome = $manifest.name
          if ($nome -match '^__MSG_([A-Za-z0-9_]+)__') {
            $chave = $Matches[1]
            $locale = if ($manifest.default_locale) { $manifest.default_locale } else { 'en' }
            foreach ($tentativa in @($locale, 'en')) {
              $arquivoMsgs = Join-Path $dirVer.FullName ("_locales\{0}\messages.json" -f $tentativa)
              if (-not (Test-Path -LiteralPath $arquivoMsgs)) { continue }
              try {
                $json = Get-Content -LiteralPath $arquivoMsgs -Raw -Encoding UTF8 | ConvertFrom-Json
                $entrada = $json.$chave
                if ($entrada -and $entrada.message) { $nome = $entrada.message; break }
              } catch { }
            }
          }
          if (-not $nome -or $nome -match '^__MSG_') { $nome = $dirId.Name }
          $versao = if ($manifest.version) { $manifest.version } else { '(sem versão)' }
          $mv = if ($null -ne $manifest.manifest_version) { $manifest.manifest_version } else { '?' }

          Write-Host ("  {0,-6} {1,-16} {2,-34} v{3,-12} MV{4}" -f $nav.Nome, $perfil.Name, $nome, $versao, $mv) -NoNewline
          Write-Host ("  [{0}]" -f $dirId.Name) -ForegroundColor DarkGray
          $total += 1
        }
      }
    }
    Write-Host ""
    Write-Host "Total: $total extensão(ões). Somente leitura — nada foi alterado." -ForegroundColor Green
    if ($total -eq 0) {
      Write-Host 'Nenhuma extensão instalada nos perfis encontrados.' -ForegroundColor Yellow
    }
  }

  'auditoria-exposicao' {
    # Auditoria azul, somente leitura: só olha processos e portas do PRÓPRIO computador.
    Write-Section 'Auditoria: navegador exposto (flags perigosas e portas de depuração)'
    $flags = @(
      @{ Padrao = '--remote-debugging-port';        Risco = 'ALTO';  Motivo = 'abre o DevTools/CDP: quem alcançar a porta controla o navegador' },
      @{ Padrao = '--remote-debugging-address';     Risco = 'ALTO';  Motivo = 'pode expor o CDP fora do loopback' },
      @{ Padrao = '--remote-allow-origins';         Risco = 'ALTO';  Motivo = 'libera origens para o WebSocket do CDP' },
      @{ Padrao = '--disable-web-security';         Risco = 'ALTO';  Motivo = 'desliga a política de mesma origem' },
      @{ Padrao = '--no-sandbox';                   Risco = 'ALTO';  Motivo = 'desliga o sandbox do navegador' },
      @{ Padrao = '--ignore-certificate-errors';    Risco = 'MEDIO'; Motivo = 'aceita certificados inválidos' },
      @{ Padrao = '--allow-running-insecure-content'; Risco = 'MEDIO'; Motivo = 'aceita conteúdo misto (http em página https)' },
      @{ Padrao = '--disable-site-isolation-trials'; Risco = 'MEDIO'; Motivo = 'enfraquece o isolamento entre sites' },
      @{ Padrao = '--user-data-dir';                Risco = 'INFO';  Motivo = 'perfil separado (normal em testes; confira se foi você)' }
    )
    $achados = 0
    $procs = @()
    try {
      $procs = @(Get-CimInstance Win32_Process -ErrorAction Stop |
        Where-Object { $_.Name -match '^(chrome|msedge|brave|firefox)\.exe$' -and $_.CommandLine })
    } catch {
      Write-Host 'Não foi possível ler a linha de comando dos processos (tente como administrador).' -ForegroundColor Yellow
    }
    $vistos = @{}
    foreach ($proc in $procs) {
      foreach ($f in $flags) {
        if ($proc.CommandLine -like ('*' + $f.Padrao + '*')) {
          $chave = '{0}|{1}' -f $proc.Name, $f.Padrao
          if ($vistos.ContainsKey($chave)) { continue }
          $vistos[$chave] = $true
          $cor = if ($f.Risco -eq 'ALTO') { 'Red' } elseif ($f.Risco -eq 'MEDIO') { 'Yellow' } else { 'Gray' }
          Write-Host ("  [{0,-5}] {1,-12} {2} - {3}" -f $f.Risco, $proc.Name, $f.Padrao, $f.Motivo) -ForegroundColor $cor
          if ($f.Risco -ne 'INFO') { $achados += 1 }
        }
      }
    }
    if ($vistos.Count -eq 0) { Write-Host '  Nenhum navegador rodando com flags de risco.' -ForegroundColor Green }

    Write-Section 'Portas de depuração em escuta (9222, 9223, 9229)'
    $portas = @(9222, 9223, 9229)
    $escutas = @()
    try { $escutas = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $portas -contains $_.LocalPort }) } catch { }
    if ($escutas.Count -eq 0) {
      Write-Host '  Nenhuma porta de depuração em escuta.' -ForegroundColor Green
    }
    foreach ($c in $escutas) {
      $dono = (Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue).ProcessName
      $loop = ($c.LocalAddress -eq '127.0.0.1' -or $c.LocalAddress -eq '::1')
      $risco = if ($loop) { 'MEDIO' } else { 'ALTO' }
      $cor = if ($loop) { 'Yellow' } else { 'Red' }
      $onde = if ($loop) { 'só neste computador (loopback)' } else { 'ACESSÍVEL PELA REDE' }
      Write-Host ("  [{0,-5}] porta {1} em {2} ({3}) - {4}" -f $risco, $c.LocalPort, $c.LocalAddress, $dono, $onde) -ForegroundColor $cor
      $achados += 1
    }
    Write-Host ""
    Write-Host ("Achados que pedem atenção: {0}. Somente leitura - nada foi alterado." -f $achados) -ForegroundColor Green
    if ($achados -gt 0) {
      Write-Host 'Dica: feche o navegador e abra de novo pelo atalho normal; use "Iniciar Edge com CDP" só quando for depurar.' -ForegroundColor DarkGray
    }
  }

  'auditoria-extensoes-risco' {
    # Auditoria azul, somente leitura: pontua as permissões das extensões já instaladas.
    Write-Section 'Auditoria: risco das extensões instaladas (por permissão)'
    $pesos = @{
      'debugger' = 5; 'nativeMessaging' = 5; 'webRequestBlocking' = 4; 'proxy' = 4; 'management' = 4
      'cookies' = 3; 'webRequest' = 3; 'history' = 3; 'downloads' = 2; 'clipboardRead' = 3; 'privacy' = 2
      'scripting' = 2; 'tabs' = 1; 'storage' = 0; 'activeTab' = 0
    }
    $hostsAmplos = @('<all_urls>', '*://*/*', 'http://*/*', 'https://*/*')
    $raizes = @(
      @{ Nome = 'Chrome'; Raiz = (Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data') },
      @{ Nome = 'Edge';   Raiz = (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\User Data') },
      @{ Nome = 'Brave';  Raiz = (Join-Path $env:LOCALAPPDATA 'BraveSoftware\Brave-Browser\User Data') }
    ) | Where-Object { $_.Raiz -and (Test-Path -LiteralPath $_.Raiz) }
    if (-not $raizes -or @($raizes).Count -eq 0) {
      Write-Host 'Nenhum perfil Chromium (Chrome/Edge/Brave) encontrado.' -ForegroundColor Yellow
      return
    }
    $lista = New-Object System.Collections.Generic.List[object]
    foreach ($nav in $raizes) {
      $perfis = @(Get-ChildItem -LiteralPath $nav.Raiz -Directory -ErrorAction SilentlyContinue |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'Preferences') })
      foreach ($perfil in $perfis) {
        $dirExt = Join-Path $perfil.FullName 'Extensions'
        if (-not (Test-Path -LiteralPath $dirExt)) { continue }
        foreach ($dirId in @(Get-ChildItem -LiteralPath $dirExt -Directory -ErrorAction SilentlyContinue)) {
          $dirVer = Get-ChildItem -LiteralPath $dirId.FullName -Directory -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending | Select-Object -First 1
          if (-not $dirVer) { continue }
          $manifest = $null
          try { $manifest = Get-Content -LiteralPath (Join-Path $dirVer.FullName 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json } catch { }
          if (-not $manifest) { continue }
          $nome = [string]$manifest.name
          if (-not $nome -or $nome -match '^__MSG_') { $nome = $dirId.Name }
          $perms = @()
          foreach ($campo in @('permissions', 'optional_permissions')) {
            foreach ($item in @($manifest.$campo)) { if ($item -is [string]) { $perms += $item } }
          }
          $hosts = @()
          foreach ($item in @($manifest.host_permissions)) { if ($item -is [string]) { $hosts += $item } }
          foreach ($item in @($manifest.permissions)) { if ($item -is [string] -and ($item -match '://' -or $item -eq '<all_urls>')) { $hosts += $item } }
          $pontos = 0
          $motivos = @()
          foreach ($pm in ($perms | Select-Object -Unique)) {
            if ($pesos.ContainsKey($pm) -and $pesos[$pm] -gt 0) { $pontos += $pesos[$pm]; $motivos += $pm }
          }
          $amplo = @($hosts | Where-Object { $hostsAmplos -contains $_ })
          if ($amplo.Count -gt 0) { $pontos += 4; $motivos += 'acesso a todos os sites' }
          if ($manifest.manifest_version -eq 2) { $pontos += 1; $motivos += 'Manifest V2 (descontinuado)' }
          $lista.Add([pscustomobject]@{
            Navegador = $nav.Nome; Perfil = $perfil.Name; Nome = $nome; Id = $dirId.Name
            Versao = [string]$manifest.version; Pontos = $pontos; Motivos = ($motivos -join ', ')
          })
        }
      }
    }
    if ($lista.Count -eq 0) {
      Write-Host 'Nenhuma extensão instalada nos perfis encontrados.' -ForegroundColor Yellow
      return
    }
    foreach ($e in ($lista | Sort-Object Pontos -Descending)) {
      $nivel = if ($e.Pontos -ge 10) { 'ALTO' } elseif ($e.Pontos -ge 5) { 'MEDIO' } else { 'BAIXO' }
      $cor = if ($nivel -eq 'ALTO') { 'Red' } elseif ($nivel -eq 'MEDIO') { 'Yellow' } else { 'Gray' }
      Write-Host ("  [{0,-5}] {1,-6} {2,-30} {3} (pts {4})" -f $nivel, $e.Navegador, $e.Nome, $e.Motivos, $e.Pontos) -ForegroundColor $cor
    }
    Write-Host ""
    Write-Host ("Total: {0} extensão(ões). Pontuação é só uma pista: revise as de nível ALTO e remova as que você não usa. Somente leitura." -f $lista.Count) -ForegroundColor Green
  }
}

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUBNwazkBYJboiSXIQ+QoGBBIN
# ItKgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUPDDeJjo9YgVtzE3aeTE2QilYCaowDQYJKoZI
# hvcNAQEBBQAEggEAWoYtqzm3BN/K0eulE1OoBxyVqQDGSV4f+39CyH+ekB/WfgjL
# ak5V+UH2NL43NmOcBYES4Qzne5eFowtRg+WAv8znZ1Eq4l5j2slXYtfxVogW4ec6
# mqgjzmO+u5ltKcoGV6dg+VUaXapz5qFd01LKDJXLW3gLhwy7fDdED48w8HrTeuEx
# FqMZco/GX3+h0LLbg/lFB4s2LE8en7AinQmNa+uEvHoWpeq/yOGt9B0snmKBc2qq
# cPpnLpnqNkaaO5rPRyh9xSXFH/TvPflPLAk05i7OvfQYF/1b7lYIDxp93u3faZSn
# kgEG9DC2kXrCTPE1SEX4l3QrurWzmSE9CzT+jA==
# SIG # End signature block
