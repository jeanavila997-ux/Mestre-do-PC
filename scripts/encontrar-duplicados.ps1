# ======================================================================================
# ENCONTRAR CONTEUDO DUPLICADO — v1.1 (somente leitura; nada é apagado)
# Recursão manual: pula reparse points/junctions, ignorando erros por pasta.
# Agrupa por tamanho exato -> hash SHA256 dos candidatos >= MinMB.
# Uso: powershell -File encontrar-duplicados.ps1 [-Caminho C:\Users\jean] [-MinMB 5]
# ======================================================================================
[CmdletBinding()]
param(
    [string]$Caminho = $env:USERPROFILE,
    [int]$MinMB = 5
)
$ErrorActionPreference = 'SilentlyContinue'
$sw = [Diagnostics.Stopwatch]::StartNew()
$excluir = @('\AppData\Local\Temp\', '\AppData\Local\Google\Chrome\User Data\', '\AppData\Local\Microsoft\Edge\User Data\', 'node_modules', '\.git\', '$Recycle.Bin', 'OneDrive')
$minBytes = [int64]($MinMB * 1MB)

"Escaneando $Caminho (>= $MinMB MB; pulando junctions e caches)..." | Write-Host

# Recursao manual com pilha: cada dir checado ignora erros e nao segue reparse points
$todos = [System.Collections.Generic.List[IO.FileInfo]]::new()
$pilha = [System.Collections.Generic.Stack[string]]::new()
$pilha.Push($Caminho)
$erros = 0
while ($pilha.Count) {
    $dir = $pilha.Pop()
    try {
        foreach ($sub in [IO.Directory]::EnumerateDirectories($dir)) {
            try {
                $attr = (Get-Item $sub -Force).Attributes
                if ($attr -band [IO.FileAttributes]::ReparsePoint) { continue }
            } catch { continue }
            if (-not ($excluir | Where-Object { $sub -like ('*' + $_ + '*') })) { $pilha.Push($sub) }
        }
        foreach ($f in [IO.Directory]::EnumerateFiles($dir)) {
            try {
                $p = (Get-Item $f -Force)
                if ($p.Length -ge $minBytes) { $todos.Add($p) }
            } catch { $erros++ }
        }
    } catch {
        $erros++
    }
}
"OK: {0} arquivos candidatos (>= {1} MB), {2} pastas com erro puladas — {3:n0}s" -f $todos.Count, $MinMB, $erros, $sw.Elapsed.TotalSeconds | Write-Host

# agrupa por tamanho exato
$dup = [System.Collections.Generic.List[object]]::new()
$mbDesperdicado = 0
$grupos = $todos | Group-Object Length | Where-Object { $_.Count -gt 1 }
"Comparaando {0} candidatos em {1} grupos por tamanho..." -f $todos.Count, $grupos.Count | Write-Host
foreach ($g in $grupos) {
    $hashes = @{}
    foreach ($file in $g.Group) {
        try {
            $h = (Get-FileHash $file.FullName -Algorithm SHA256).Hash
            if ($hashes.ContainsKey($h)) {
                $dup.Add([pscustomobject]@{ Hash = $h; Mb = [math]::Round($file.Length / 1MB, 1); Original = $hashes[$h]; Duplicado = $file.FullName })
                $mbDesperdicado += ($file.Length / 1MB)
            } else { $hashes[$h] = $file.FullName }
        } catch { }
    }
}
"=== DUPLICADOS: $($dup.Count) duplicados — $([math]::Round($mbDesperdicado,1)) MB desperdicados ===" | Write-Host -ForegroundColor Green
$dup | Sort-Object Mb -Descending | Select-Object -First 25 | ForEach-Object {
    Write-Host ("[{0:n1} MB] {1}" -f $_.Mb, $_.Duplicado); Write-Host ("      = {0}" -f $_.Original) -ForegroundColor DarkGray
}
# relatorio completo
$rel = if ($env:MESTRE_PROJETO_PATH) { Join-Path $env:MESTRE_PROJETO_PATH 'scripts\logs' } else { $env:TEMP }
New-Item -ItemType Directory -Force -Path $rel | Out-Null
$arq = Join-Path $rel ("duplicados-" + (Get-Date).ToString('yyyyMMdd-HHmmss') + '.csv')
$dup | Export-Csv $arq -NoTypeInformation -Encoding UTF8
Write-Host ("Relatorio completo: $arq — total em {0:n0}s" -f $sw.Elapsed.TotalSeconds)
