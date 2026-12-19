#Requires -Version 7
<#
.SYNOPSIS
  Configura a TYPESAFE_API_KEY para o Mestre do PC e testa a integração.

.DESCRIPTION
  Grava a chave no HKCU\Environment (o Mestre carrega de lá em
  mcp-server/index.js — ver rotina winreg dos tools visuais Jev),
  divulga a mudança de ambiente e faz um teste de ponta a ponta com a
  SDK Python (typesafe-sdk) usando uma pergunta Noul ("Is `apple` a fruit?").

  Nada é impresso além de status; o valor da chave NUNCA é ecoado.

.EXAMPLE
  pwsh -NoProfile -File .\scripts\configurar-chave-typesafe.ps1 -Chave "TS_..."
  pwsh -NoProfile -File .\scripts\configurar-chave-typesafe.ps1 -Testar # só testa
#>
param(
  [string]$Chave,
  [switch]$Testar
)

$ErrorActionPreference = 'Stop'

function Get-ChaveArmazenada {
  return [Environment]::GetEnvironmentVariable('TYPESAFE_API_KEY', 'User')
}

if (-not $Testar) {
  if (-not $Chave) {
    $Chave = Read-Host -Prompt 'Cole a TYPESAFE_API_KEY (a entrada fica oculta)'
  }
  if (-not $Chave) { throw 'Nenhuma chave informada.' }

  [Environment]::SetEnvironmentVariable('TYPESAFE_API_KEY', $Chave, 'User')

  # Divulga WM_SETTINGCHANGE para que novos processos do Explorer vejam a variável
  $null = Add-Type -Namespace Win32 -Name NativeMethods -PassThru -ErrorAction SilentlyContinue
  Add-Type -MemberDefinition '[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)] public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);' -Name NativeMethods -Namespace Win32 -ErrorAction SilentlyContinue
  $result = [UIntPtr]::Zero
  $null = [Win32.NativeMethods]::SendMessageTimeout([IntPtr]0xFFFF, 0x001A, [UIntPtr]::Zero, 'Environment', 2, 5000, [ref]$result)

  Write-Host '[OK] TYPESAFE_API_KEY gravada em HKCU\Environment (valor não exibido).'
}

# --- Verificação: SDK Python presente ---
$pyOk = & python -c "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('typesafe_sdk') else 1)" 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Host '[AVISO] typesafe-sdk não instalada — instalando…'
  pip install --quiet typesafe-sdk
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar typesafe-sdk (pip).' }
} else {
  Write-Host '[OK] typesafe-sdk (Python) presente.'
}

# --- Teste de ponta a ponta (Noul real contra a API Jev) ---
$armazenada = Get-ChaveArmazenada
if (-not $armazenada) { throw 'TYPESAFE_API_KEY não encontrada em HKCU\Environment.' }

$py = @"
import os, json, winreg
k = winreg.OpenKey(winreg.HKEY_CURRENT_USER, 'Environment')
os.environ['TYPESAFE_API_KEY'] = winreg.QueryValueEx(k, 'TYPESAFE_API_KEY')[0]
from typesafe_sdk import TypeSafeClient, Noul
c = TypeSafeClient()
r = c.system_one(
    'apple - the fruit of the rose family, Malus domestica',
    {'fruit_check': Noul(instructions='Is `apple` a fruit?')},
)
ans = r.answers['fruit_check']
print(json.dumps({'status': 'ok', 'noul': ans.noul, 'model': r.model}))
"@
$tmp = Join-Path $env:TEMP 'mestre-typesafe-teste.py'
Set-Content -Path $tmp -Value $py -Encoding UTF8
& python $tmp
if ($LASTEXITCODE -ne 0) { throw 'Teste contra a API Jev falhou — confira a chave no console TypeSafe.' }
Write-Host '[OK] Integração TypeSafe (Jev) validada de ponta a ponta.'
