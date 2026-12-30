<#
.SYNOPSIS
    Compilador de Aulas para Fontes do Google NotebookLM.
.DESCRIPTION
    Reúne todas as aulas de um módulo em um único arquivo de texto limpo (.md)
    otimizado para processamento e geração de Audio Overviews no NotebookLM.
#>

param (
    [string]$Modulo = ""
)

$basePath = Split-Path -Parent $PSScriptRoot

if (-not $Modulo) {
    $Modulo = Read-Host "Digite o número do Módulo a compilar (ex: 00, 01, 02)"
}

$moduloFolder = Get-ChildItem -Path "$basePath\01 - Modulos e Aulas" -Directory | Where-Object { $_.Name -like "Modulo $Modulo -*" } | Select-Object -First 1

if (-not $moduloFolder) {
    Write-Error "Pasta do Módulo $Modulo não foi encontrada!"
    exit
}

$outputDir = "$basePath\04 - Gemini e NotebookLM Studio\Fontes Preparadas"
if (-not (Test-Path $outputDir)) {
    New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
}

$outputFile = Join-Path $outputDir "Fonte_Compilada_Modulo_$Modulo.md"

$arquivos = Get-ChildItem -Path $moduloFolder.FullName -Filter "*.md" | Where-Object { $_.Name -notlike "00 - Visao Geral*" } | Sort-Object Name

if ($arquivos.Count -eq 0) {
    Write-Warning "Nenhuma aula encontrada para compilar no Módulo $Modulo."
    exit
}

$buffer = New-Object System.Text.StringBuilder
[void]$buffer.AppendLine("# Material Didatico Compilado: Modulo $Modulo")
[void]$buffer.AppendLine("> Gerado automaticamente para o Google NotebookLM em $(Get-Date -Format 'dd/MM/yyyy HH:mm')")
[void]$buffer.AppendLine("")

foreach ($arq in $arquivos) {
    $raw = Get-Content $arq.FullName -Raw -Encoding UTF8
    
    # Remover Frontmatter YAML (--- ... ---)
    $limpo = $raw -replace '(?s)^---.*?---\s*', ''
    
    # Remover referências locais do Obsidian ![[...]]
    $limpo = $limpo -replace '!\[\[.*?\]\]', '[Recurso Multimidia]'

    # Converter links internos do Obsidian em texto comum.
    $limpo = $limpo -replace '\[\[([^\]|#]+)\|([^\]]+)\]\]', '$2'
    $limpo = $limpo -replace '\[\[([^\]|#]+)(?:#[^\]]+)?\]\]', '$1'
    
    [void]$buffer.AppendLine("---")
    [void]$buffer.AppendLine("## Documento de Aula: $($arq.BaseName)")
    [void]$buffer.AppendLine("")
    [void]$buffer.AppendLine($limpo.Trim())
    [void]$buffer.AppendLine("")
}

[System.IO.File]::WriteAllText($outputFile, $buffer.ToString(), [System.Text.Encoding]::UTF8)
Write-Host "[OK] Arquivo compilado com sucesso!" -ForegroundColor Green
Write-Host "[INFO] Caminho: $outputFile" -ForegroundColor Cyan
Write-Host "[NOTEBOOKLM] Pronto para upload em: https://notebooklm.google.com" -ForegroundColor Yellow
