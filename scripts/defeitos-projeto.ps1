#requires -Version 5.1
<#
.SYNOPSIS
  Lista todos os defeitos do projeto Mestre do PC (varredura somente leitura).

.DESCRIPTION
  Habilidade "defeitos": percorre o projeto e reporta problemas agrupados por
  severidade (CRITICO, ALTO, MEDIO, BAIXO), com arquivo:linha quando aplicavel.

  Verificacoes:
   1. Estrutura minima do projeto
   2. JSON invalidos
   3. Whitelist (allowed-operations.json): IDs duplicados, campos ausentes,
      sintaxe PowerShell invalida, aspas tipograficas, scripts referenciados
      que nao existem
   4. Catalogo de skills (chat-skills.json / mcp-skills.json): IDs duplicados
      e campos vazios
   5. Sintaxe JavaScript/Node (node --check)
   6. Sintaxe PowerShell (Parser)
   7. Segredos hardcoded (padroes de chave/token)
   8. TODOs pendentes (TODO/FIXME/HACK/XXX)
   9. Testes unitarios de v10 (node --test)

  Nao modifica os arquivos do projeto; o passo 9 executa a suite de testes unitarios, que escreve logs de auditoria. Nao executa comandos da whitelist.

.PARAMETER Root
  Pasta raiz do projeto. Padrao: $env:MESTRE_PROJETO_PATH ou a pasta pai de scripts\.

.PARAMETER NoTests
  Pula a execucao dos testes unitarios.

.EXAMPLE
  pwsh -NoProfile -File scripts\defeitos-projeto.ps1
#>
[CmdletBinding()]
param(
  [string]$Root,
  [switch]$NoTests
)

$ErrorActionPreference = 'Continue'

if (-not $Root) {
  if ($env:MESTRE_PROJETO_PATH) { $Root = $env:MESTRE_PROJETO_PATH }
  elseif ($PSScriptRoot) { $Root = Split-Path -Parent $PSScriptRoot }
  else { $Root = (Get-Location).Path }
}
if (-not (Test-Path -LiteralPath $Root)) {
  Write-Host "Pasta do projeto nao encontrada: $Root" -ForegroundColor Red
  exit 1
}
$Root = (Resolve-Path -LiteralPath $Root).Path.TrimEnd('\')

$SEV_LABEL = @{ CRITICO = 'CRITICO'; ALTO = 'ALTO'; MEDIO = 'MEDIO'; BAIXO = 'BAIXO' }
$SEV_COLOR = @{ CRITICO = 'Red'; ALTO = 'Magenta'; MEDIO = 'Yellow'; BAIXO = 'DarkGray' }
$SEV_ORDER = @('CRITICO', 'ALTO', 'MEDIO', 'BAIXO')

$script:defeitos = New-Object System.Collections.ArrayList

function Add-Defeito {
  param(
    [ValidateSet('CRITICO', 'ALTO', 'MEDIO', 'BAIXO')][string]$Sev,
    [string]$Area,
    [string]$Msg,
    [string]$File = '',
    [int]$Line = 0
  )
  $obj = [pscustomobject]@{ Sev = $Sev; Area = $Area; Msg = $Msg; File = $File; Line = $Line }
  [void]$script:defeitos.Add($obj)
  $loc = ''
  if ($File) { if ($Line -gt 0) { $loc = " ($File`:$Line)" } else { $loc = " ($File)" } }
  Write-Host ("  [{0}] {1}{2}" -f $SEV_LABEL[$Sev], $Msg, $loc) -ForegroundColor $SEV_COLOR[$Sev]
}

function Write-Section {
  param([string]$Title)
  Write-Host ''
  Write-Host ("== {0} ==" -f $Title) -ForegroundColor Cyan
}

function Get-RelPath {
  param([string]$FullName)
  if ($FullName.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase)) {
    return $FullName.Substring($Root.Length).TrimStart('\')
  }
  return $FullName
}

# Diretorios ignorados: dependencias, VCS, caches, skills importadas de terceiros
$script:ExcludedDirs = @(
  'node_modules', '.git', 'temp', 'dist', 'Backups', '__pycache__', '.venv', 'coverage',
  'logs', '.next', '.agents', '.claude', '.qwen', '.codesight', '.postman', '.vscode', '.cache',
  'docs'
)
$script:FileCache = @{}

function Get-ProjectFiles {
  param([string[]]$Extensions)
  $key = ($Extensions -join ',')
  if ($script:FileCache.ContainsKey($key)) { return $script:FileCache[$key] }
  $extSet = @{}
  foreach ($e in $Extensions) { $extSet[$e.ToLowerInvariant()] = $true }
  $result = New-Object System.Collections.Generic.List[System.IO.FileInfo]
  $stack = New-Object System.Collections.Generic.Stack[string]
  $stack.Push($Root)
  while ($stack.Count -gt 0) {
    $dir = $stack.Pop()
    $subs = @()
    try { $subs = [System.IO.Directory]::GetDirectories($dir) } catch { $subs = @() }
    foreach ($s in $subs) {
      $name = [System.IO.Path]::GetFileName($s)
      if ($script:ExcludedDirs -contains $name) { continue }
      $stack.Push($s)
    }
    $files = @()
    try { $files = [System.IO.Directory]::GetFiles($dir) } catch { $files = @() }
    foreach ($f in $files) {
      $ext = [System.IO.Path]::GetExtension($f).ToLowerInvariant()
      if ($extSet.ContainsKey($ext)) {
        $result.Add((New-Object System.IO.FileInfo($f)))
      }
    }
  }
  $script:FileCache[$key] = $result
  return $result
}

function Read-TextFile {
  param([string]$Path)
  try { return [System.IO.File]::ReadAllText($Path) } catch { return '' }
}

$nodeExe = $null
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd) { $nodeExe = $nodeCmd.Source }

Write-Host ''
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host ' DEFEITOS DO PROJETO - Mestre do PC' -ForegroundColor Cyan
Write-Host (" Projeto: {0}" -f $Root) -ForegroundColor Cyan
Write-Host (" Data:    {0}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan

# ---------------------------------------------------------------- 1. Estrutura
Write-Section '1/9 Estrutura minima'
$essenciais = @(
  'package.json',
  'v10\launcher.js',
  'v10\index.html',
  'v10\allowed-operations.json',
  'v10\operation-registry.js',
  'v10\chat-integrado\chat-integrado.html',
  'v10\chat-integrado\chat-integrado.js',
  'v10\chat-integrado\chat-skills.json',
  'mcp-server\index.js',
  'scripts\defeitos-projeto.ps1'
)
$antes = $script:defeitos.Count
foreach ($rel in $essenciais) {
  if (-not (Test-Path -LiteralPath (Join-Path $Root $rel))) {
    Add-Defeito -Sev 'CRITICO' -Area 'Estrutura' -Msg 'Arquivo essencial ausente' -File $rel
  }
}
if ($script:defeitos.Count -eq $antes) { Write-Host '  Nenhum defeito encontrado.' -ForegroundColor Green }

# ---------------------------------------------------------------- 2. JSON
Write-Section '2/9 JSON validos'
$jsonFiles = Get-ProjectFiles -Extensions @('.json')
$antes = $script:defeitos.Count
foreach ($f in $jsonFiles) {
  $rel = Get-RelPath $f.FullName
  if ($rel -match '(^|\\)package-lock\.json$') { continue }
  if ($f.Length -gt 5MB) {
    Add-Defeito -Sev 'BAIXO' -Area 'JSON' -Msg ("Arquivo JSON grande ({0:N1} MB) - revisar se e necessario" -f ($f.Length / 1MB)) -File $rel
    continue
  }
  try {
    $null = (Read-TextFile $f.FullName) | ConvertFrom-Json -ErrorAction Stop
  } catch {
    $msg = $_.Exception.Message -replace '\s+', ' '
    if ($msg.Length -gt 160) { $msg = $msg.Substring(0, 160) + '...' }
    Add-Defeito -Sev 'CRITICO' -Area 'JSON' -Msg ("JSON invalido: {0}" -f $msg) -File $rel
  }
}
if ($script:defeitos.Count -eq $antes) { Write-Host ("  {0} arquivos JSON validos." -f $jsonFiles.Count) -ForegroundColor Green }

# ---------------------------------------------------------------- 3. Whitelist
Write-Section '3/9 Whitelist (allowed-operations.json)'
$opsPath = Join-Path $Root 'v10\allowed-operations.json'
$antes = $script:defeitos.Count
if (Test-Path -LiteralPath $opsPath) {
  $opsData = $null
  try { $opsData = (Read-TextFile $opsPath) | ConvertFrom-Json -ErrorAction Stop } catch { }
  if (-not $opsData) {
    Add-Defeito -Sev 'CRITICO' -Area 'Whitelist' -Msg 'Nao foi possivel carregar allowed-operations.json' -File 'v10\allowed-operations.json'
  } else {
    $ops = @($opsData.operations)
    Write-Host ("  {0} operacoes cadastradas." -f $ops.Count) -ForegroundColor DarkGray

    # IDs duplicados
    $dups = $ops | Group-Object id | Where-Object { $_.Count -gt 1 }
    foreach ($d in $dups) {
      Add-Defeito -Sev 'ALTO' -Area 'Whitelist' -Msg ("ID de operacao duplicado ({0}x): '{1}'" -f $d.Count, $d.Name) -File 'v10\allowed-operations.json'
    }

    # Campos obrigatorios, aspas tipograficas e sintaxe PowerShell
    $curlyQuotes = [char[]]@(0x2018, 0x2019, 0x201A, 0x201B, 0x201C, 0x201D, 0x201E, 0x201F)
    $token = $null
    $parseErrors = $null
    foreach ($op in $ops) {
      $id = [string]$op.id
      $opRef = if ($id) { $id } else { '(sem id)' }
      foreach ($campo in @('id', 'title', 'category', 'command')) {
        $val = $op.$campo
        if (-not $val -or ([string]$val).Trim().Length -eq 0) {
          Add-Defeito -Sev 'MEDIO' -Area 'Whitelist' -Msg ("Operacao '{0}' sem campo obrigatorio '{1}'" -f $opRef, $campo) -File 'v10\allowed-operations.json'
        }
      }
      $cmd = [string]$op.command
      if (-not $cmd) { continue }
      if ($cmd.IndexOfAny($curlyQuotes) -ge 0) {
        Add-Defeito -Sev 'ALTO' -Area 'Whitelist' -Msg ("Comando da operacao '{0}' contem aspas tipograficas" -f $opRef) -File 'v10\allowed-operations.json'
      }
      $parseErrors = $null
      $token = $null
      [void][System.Management.Automation.Language.Parser]::ParseInput($cmd, [ref]$token, [ref]$parseErrors)
      if ($parseErrors -and $parseErrors.Count -gt 0) {
        $first = ($parseErrors[0].Message -replace '\s+', ' ')
        Add-Defeito -Sev 'ALTO' -Area 'Whitelist' -Msg ("Sintaxe PowerShell invalida na operacao '{0}': {1}" -f $opRef, $first) -File 'v10\allowed-operations.json'
      }
      # Scripts referenciados que nao existem
      $matches = [regex]::Matches($cmd, 'scripts[\\/]([A-Za-z0-9_.\-]+\.(?:ps1|js|mjs|cjs|bat|cmd|py))', 'IgnoreCase')
      $seen = @{}
      foreach ($m in $matches) {
        $scriptName = $m.Groups[1].Value
        if ($seen.ContainsKey($scriptName)) { continue }
        $seen[$scriptName] = $true
        $ok = (Test-Path -LiteralPath (Join-Path $Root "scripts\$scriptName")) -or (Test-Path -LiteralPath (Join-Path $Root "v10\scripts\$scriptName"))
        if (-not $ok) {
          Add-Defeito -Sev 'MEDIO' -Area 'Whitelist' -Msg ("Operacao '{0}' referencia script inexistente: scripts\{1}" -f $opRef, $scriptName) -File 'v10\allowed-operations.json'
        }
      }
    }
  }
}
if ($script:defeitos.Count -eq $antes) { Write-Host '  Nenhum defeito encontrado.' -ForegroundColor Green }

# ---------------------------------------------------------------- 4. Skills
Write-Section '4/9 Catalogos de skills'
$antes = $script:defeitos.Count
$skillFiles = @(
  @{ Rel = 'v10\chat-integrado\chat-skills.json'; Label = 'chat-skills' },
  @{ Rel = 'mcp-server\mcp-skills.json'; Label = 'mcp-skills' }
)
$allSkillIds = @{}
foreach ($sf in $skillFiles) {
  $full = Join-Path $Root $sf.Rel
  if (-not (Test-Path -LiteralPath $full)) { continue }
  $data = $null
  try { $data = (Read-TextFile $full) | ConvertFrom-Json -ErrorAction Stop } catch { continue }
  $items = @($data.items)
  Write-Host ("  {0}: {1} itens." -f $sf.Label, $items.Count) -ForegroundColor DarkGray
  $dups = $items | Group-Object id | Where-Object { $_.Count -gt 1 }
  foreach ($d in $dups) {
    Add-Defeito -Sev 'ALTO' -Area 'Skills' -Msg ("ID de skill duplicado em {0} ({1}x): '{2}'" -f $sf.Label, $d.Count, $d.Name) -File $sf.Rel
  }
  foreach ($it in $items) {
    $sid = [string]$it.id
    if (-not $sid) {
      Add-Defeito -Sev 'MEDIO' -Area 'Skills' -Msg ("Item sem id em {0}" -f $sf.Label) -File $sf.Rel
      continue
    }
    if ($allSkillIds.ContainsKey($sid)) {
      Add-Defeito -Sev 'MEDIO' -Area 'Skills' -Msg ("ID '{0}' existe em {1} e em {2}" -f $sid, $allSkillIds[$sid], $sf.Label) -File $sf.Rel
    } else {
      $allSkillIds[$sid] = $sf.Label
    }
    if (-not ([string]$it.title).Trim()) { Add-Defeito -Sev 'MEDIO' -Area 'Skills' -Msg ("Skill '{0}' sem title" -f $sid) -File $sf.Rel }
    if (-not ([string]$it.description).Trim()) { Add-Defeito -Sev 'MEDIO' -Area 'Skills' -Msg ("Skill '{0}' sem description" -f $sid) -File $sf.Rel }
    if (-not ([string]$it.body).Trim()) { Add-Defeito -Sev 'BAIXO' -Area 'Skills' -Msg ("Skill '{0}' sem body" -f $sid) -File $sf.Rel }
  }
}
if ($script:defeitos.Count -eq $antes) { Write-Host '  Nenhum defeito encontrado.' -ForegroundColor Green }

# ---------------------------------------------------------------- 5. Sintaxe JS
Write-Section '5/9 Sintaxe JavaScript (node --check)'
$antes = $script:defeitos.Count
$jsFiles = Get-ProjectFiles -Extensions @('.js', '.mjs', '.cjs')
if (-not $nodeExe) {
  Add-Defeito -Sev 'MEDIO' -Area 'JS' -Msg 'Node.js nao encontrado no PATH - nao foi possivel verificar sintaxe JavaScript'
} else {
  $checked = 0
  foreach ($f in $jsFiles) {
    if ($f.Name -match '\.min\.js$') { continue }
    $checked++
    $out = & $nodeExe --check $f.FullName 2>&1
    if ($LASTEXITCODE -ne 0) {
      $detail = ($out | Out-String) -replace '\s+', ' '
      $line = 0
      $m = [regex]::Match($detail, ':(\d+)\s')
      if ($m.Success) { $line = [int]$m.Groups[1].Value }
      if ($detail.Length -gt 180) { $detail = $detail.Substring(0, 180) + '...' }
      Add-Defeito -Sev 'ALTO' -Area 'JS' -Msg ("Erro de sintaxe: {0}" -f $detail) -File (Get-RelPath $f.FullName) -Line $line
    }
  }
  Write-Host ("  {0} arquivos JS verificados." -f $checked) -ForegroundColor DarkGray
}
if ($script:defeitos.Count -eq $antes) { Write-Host '  Nenhum defeito encontrado.' -ForegroundColor Green }

# ---------------------------------------------------------------- 6. Sintaxe PS
Write-Section '6/9 Sintaxe PowerShell (Parser)'
$antes = $script:defeitos.Count
$psFiles = Get-ProjectFiles -Extensions @('.ps1')
$psChecked = 0
foreach ($f in $psFiles) {
  $psChecked++
  $tokens = $null
  $errors = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$tokens, [ref]$errors)
  if ($errors -and $errors.Count -gt 0) {
    $first = $errors[0]
    $ln = 0
    if ($first.Extent -and $first.Extent.StartLineNumber) { $ln = [int]$first.Extent.StartLineNumber }
    $msg = ($first.Message -replace '\s+', ' ')
    if ($msg.Length -gt 160) { $msg = $msg.Substring(0, 160) + '...' }
    Add-Defeito -Sev 'ALTO' -Area 'PowerShell' -Msg ("Erro de sintaxe: {0}" -f $msg) -File (Get-RelPath $f.FullName) -Line $ln
  }
}
Write-Host ("  {0} arquivos PowerShell verificados." -f $psChecked) -ForegroundColor DarkGray
if ($script:defeitos.Count -eq $antes) { Write-Host '  Nenhum defeito encontrado.' -ForegroundColor Green }

# ---------------------------------------------------------------- 7. Segredos
Write-Section '7/9 Segredos hardcoded'
$antes = $script:defeitos.Count
$secretPatterns = @(
  @{ Name = 'Google API key'; Rx = 'AIza[0-9A-Za-z_\-]{35}' },
  @{ Name = 'OpenAI API key'; Rx = 'sk-[A-Za-z0-9_\-]{32,}' },
  @{ Name = 'Anthropic API key'; Rx = 'sk-ant-[A-Za-z0-9_\-]{20,}' },
  @{ Name = 'GitHub token'; Rx = '(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,})' },
  @{ Name = 'AWS access key'; Rx = 'AKIA[0-9A-Z]{16}' },
  @{ Name = 'Slack token'; Rx = 'xox[baprs]-[0-9A-Za-z\-]{10,}' },
  @{ Name = 'Chave privada PEM'; Rx = '-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----' }
)
$scanFiles = Get-ProjectFiles -Extensions @('.js', '.mjs', '.cjs', '.ps1', '.html', '.json')
$secretChecked = 0
foreach ($f in $scanFiles) {
  if ($f.Length -eq 0 -or $f.Length -gt 600KB) { continue }
  $rel = Get-RelPath $f.FullName
  if ($rel -match '(^|\\)(package-lock\.json|allowed-operations\.json(\.bak)?|chat-skills\.json\.bak.*)$') { continue }
  if ($rel -match '^(sugest[oõ]es|sucessoes)\\') { continue }
  $text = Read-TextFile $f.FullName
  if (-not $text) { continue }
  $secretChecked++
  $lines = $text -split "`r?`n"
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $ln = $lines[$i]
    if ($ln.Length -gt 2000) { continue }
    foreach ($sp in $secretPatterns) {
      if ([regex]::IsMatch($ln, $sp.Rx)) {
        Add-Defeito -Sev 'ALTO' -Area 'Segredos' -Msg ("Possivel segredo hardcoded ({0}) - valor omitido" -f $sp.Name) -File $rel -Line ($i + 1)
      }
    }
  }
}
Write-Host ("  {0} arquivos analisados." -f $secretChecked) -ForegroundColor DarkGray
if ($script:defeitos.Count -eq $antes) { Write-Host '  Nenhum defeito encontrado.' -ForegroundColor Green }

# ---------------------------------------------------------------- 8. TODOs
Write-Section '8/9 Pendencias marcadas (TODO/FIXME/HACK/XXX)'
$antes = $script:defeitos.Count
$todoFiles = Get-ProjectFiles -Extensions @('.js', '.mjs', '.cjs', '.ps1', '.html')
$todoRx = [regex]'\b(TODO|FIXME|HACK|XXX)\b'
$todos = New-Object System.Collections.ArrayList
foreach ($f in $todoFiles) {
  if ($f.Length -eq 0 -or $f.Length -gt 600KB) { continue }
  $rel = Get-RelPath $f.FullName
  if ($rel -match '\.min\.js$') { continue }
  if ($rel -match '^scripts\\defeitos-projeto\.ps1$') { continue }
  $text = Read-TextFile $f.FullName
  if (-not $text) { continue }
  $lines = $text -split "`r?`n"
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $m = $todoRx.Match($lines[$i])
    if ($m.Success) {
      $snippet = $lines[$i].Trim()
      if ($snippet.Length -gt 110) { $snippet = $snippet.Substring(0, 110) + '...' }
      [void]$todos.Add([pscustomobject]@{ Sev = 'BAIXO'; Area = 'TODO'; File = $rel; Line = ($i + 1); Tag = $m.Value; Msg = ("{0}: {1}" -f $m.Value, $snippet) })
    }
  }
}
$mostrar = [Math]::Min($todos.Count, 40)
for ($i = 0; $i -lt $mostrar; $i++) {
  $t = $todos[$i]
  Add-Defeito -Sev 'BAIXO' -Area 'TODO' -Msg $t.Msg -File $t.File -Line $t.Line
}
if ($todos.Count -gt $mostrar) {
  $restantes = $todos.Count - $mostrar
  [void]$script:defeitos.Add([pscustomobject]@{ Sev = 'BAIXO'; Area = 'TODO'; Msg = ("+ {0} pendencias TODO/FIXME nao listadas" -f $restantes); File = ''; Line = 0 })
  Write-Host ("  [BAIXO] + {0} pendencias TODO/FIXME nao listadas (total {1})" -f $restantes, $todos.Count) -ForegroundColor DarkGray
}
if ($todos.Count -eq 0) { Write-Host '  Nenhuma pendencia marcada.' -ForegroundColor Green }

# ---------------------------------------------------------------- 9. Testes
Write-Section '9/9 Testes unitarios (v10, node --test)'
$antes = $script:defeitos.Count
if ($NoTests) {
  Write-Host '  Pulado (-NoTests).' -ForegroundColor DarkGray
} elseif (-not $nodeExe) {
  Add-Defeito -Sev 'MEDIO' -Area 'Testes' -Msg 'Node.js nao encontrado no PATH - testes nao executados'
} else {
  $testDir = Join-Path $Root 'v10'
  $testFiles = @()
  if (Test-Path -LiteralPath $testDir) {
    $testFiles = @(Get-ChildItem -LiteralPath $testDir -Recurse -File -Filter '*.test.mjs' -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\(node_modules|temp)\\' } | ForEach-Object { $_.FullName })
  }
  if ($testFiles.Count -eq 0) {
    Add-Defeito -Sev 'BAIXO' -Area 'Testes' -Msg 'Nenhum arquivo *.test.mjs encontrado em v10'
  } else {
    $tmpOut = Join-Path ([System.IO.Path]::GetTempPath()) ("defeitos-testes-{0}.out" -f $PID)
    $tmpErr = Join-Path ([System.IO.Path]::GetTempPath()) ("defeitos-testes-{0}.err" -f $PID)
    $argList = @('--test') + $testFiles
    $p = $null
    try {
      $p = Start-Process -FilePath $nodeExe -ArgumentList $argList -WorkingDirectory $testDir -NoNewWindow -PassThru -RedirectStandardOutput $tmpOut -RedirectStandardError $tmpErr
      if (-not $p.WaitForExit(120000)) {
        try { $p.Kill() } catch { }
        Add-Defeito -Sev 'MEDIO' -Area 'Testes' -Msg 'Testes excederam 120s e foram interrompidos'
      } else {
        $stdout = if (Test-Path $tmpOut) { Read-TextFile $tmpOut } else { '' }
        $pass = 0; $fail = 0
        foreach ($line in ($stdout -split "`r?`n")) {
          if ($line -match '^\s*.?\s*pass\s+(\d+)\s*$') { $pass = [int]$Matches[1] }
          if ($line -match '^\s*.?\s*fail\s+(\d+)\s*$') { $fail = [int]$Matches[1] }
        }
        if ($fail -gt 0) {
          Add-Defeito -Sev 'ALTO' -Area 'Testes' -Msg ("{0} de {1} testes falhando" -f $fail, ($pass + $fail))
          $fails = @($stdout -split "`r?`n" | Where-Object { $_ -match '^\s*.?\s*[xX✖]\s' } | Select-Object -First 15)
          foreach ($fl in $fails) {
            $name = ($fl -replace '^\s*.?\s*[xX✖]\s*', '').Trim()
            if ($name) { Add-Defeito -Sev 'ALTO' -Area 'Testes' -Msg ("Teste falhou: {0}" -f $name) }
          }
        } else {
          Write-Host ("  {0} testes passando em {1} arquivos." -f $pass, $testFiles.Count) -ForegroundColor Green
        }
      }
    } catch {
      Add-Defeito -Sev 'MEDIO' -Area 'Testes' -Msg ("Nao foi possivel executar os testes: {0}" -f $_.Exception.Message)
    } finally {
      Remove-Item -LiteralPath $tmpOut -ErrorAction SilentlyContinue
      Remove-Item -LiteralPath $tmpErr -ErrorAction SilentlyContinue
    }
  }
}
if ($script:defeitos.Count -eq $antes -and -not $NoTests) { Write-Host '  Nenhum defeito encontrado.' -ForegroundColor Green }

# ---------------------------------------------------------------- Resumo
Write-Host ''
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host ' RESUMO' -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan
$total = $script:defeitos.Count
foreach ($sev in $SEV_ORDER) {
  $n = @($script:defeitos | Where-Object { $_.Sev -eq $sev }).Count
  $color = if ($n -gt 0) { $SEV_COLOR[$sev] } else { 'Green' }
  Write-Host ("  {0,-8} {1}" -f ($SEV_LABEL[$sev] + ':'), $n) -ForegroundColor $color
}
Write-Host ("  TOTAL:   {0} defeito(s) encontrado(s)" -f $total) -ForegroundColor $(if ($total -eq 0) { 'Green' } else { 'Yellow' })
Write-Host ''
exit 0

# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUiUY6lfp4j1/8ylrghJQu8/jl
# WqigggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQUDZGrMLy9ESp56NCQ0gOQ7JRNOmQwDQYJKoZI
# hvcNAQEBBQAEggEA0ldJZLoybGb9Jj8tcy9GxdQ0/xAB8/i8xIwp/ZSmsVFT79V/
# UXJFGB3ZL8rP2W7rY2hIV/O95BGOxEVwrLoqMc6HrHWEFgQZG5BSsjAaQv1EjQ6X
# JyWc6Ajg8We7uWybNawr/SW2T4IG8fARahvmLoI3j2+Uaat+/NqrMychq77grWHi
# nnCPw6MqRklKvY2NgJgB19uBP0x8mGm+3a4QVMfWUScvwyfRd+Nwr76DlmxTvqbj
# uVsMplqRFYcQTpvZ5Hwma3nwVxtlab1ZZ97hi5WQzIIUwyU3k8eggbOKDkZamMKo
# QKF8VkGQkPiPyqTW+JSiwhmpzMOmyvyHInnPcw==
# SIG # End signature block
