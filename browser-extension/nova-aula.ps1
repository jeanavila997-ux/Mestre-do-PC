<#
.SYNOPSIS
    Script gerador automático de novas aulas para o Master Course Template.
.DESCRIPTION
    Cria uma nova aula no módulo especificado com metadados YAML (frontmatter)
    e estrutura completa a partir dos templates do cofre.
#>

param (
    [string]$Modulo = "",
    [string]$NumeroAula = "",
    [string]$Titulo = "",
    [ValidateSet("completa", "pratica")]
    [string]$Tipo = "completa"
)

$basePath = Split-Path -Parent $PSScriptRoot

if (-not $Modulo) {
    $Modulo = Read-Host "Digite o número do Módulo (ex: 01, 02, 03)"
}
if (-not $NumeroAula) {
    $NumeroAula = Read-Host "Digite o número da Aula (ex: 01, 02, 03)"
}
if (-not $Titulo) {
    $Titulo = Read-Host "Digite o Título da Aula"
}

if ($Modulo -notmatch '^\d{2}$') {
    Write-Error "Modulo deve ter dois digitos, por exemplo: 01."
    exit 1
}
if ($NumeroAula -notmatch '^\d{2}$') {
    Write-Error "NumeroAula deve ter dois digitos, por exemplo: 03."
    exit 1
}
if ([string]::IsNullOrWhiteSpace($Titulo)) {
    Write-Error "Titulo nao pode ficar vazio."
    exit 1
}

# Localizar a pasta do módulo correspondente
$moduloFolder = Get-ChildItem -Path "$basePath\01 - Modulos e Aulas" -Directory | Where-Object { $_.Name -like "Modulo $Modulo -*" } | Select-Object -First 1

if (-not $moduloFolder) {
    Write-Warning "Pasta do Módulo $Modulo não encontrada. Criando pasta padrão..."
    $moduloPath = "$basePath\01 - Modulos e Aulas\Modulo $Modulo - Novo Modulo"
    New-Item -ItemType Directory -Path $moduloPath -Force | Out-Null
} else {
    $moduloPath = $moduloFolder.FullName
}

$slugTitulo = (($Titulo.Trim() -replace '[<>:"/\\|?*]', '') -replace '\s+', ' ')
if (-not $slugTitulo) {
    Write-Error "Titulo nao possui caracteres validos para nome de arquivo."
    exit 1
}
$nomeArquivo = "Aula $Modulo.$NumeroAula - $slugTitulo.md"
$caminhoFinal = Join-Path $moduloPath $nomeArquivo

if (Test-Path $caminhoFinal) {
    Write-Error "O arquivo $nomeArquivo já existe neste módulo!"
    exit 1
}

$templateName = if ($Tipo -eq "pratica") { "Template - Aula Pratica (Mao na Massa).md" } else { "Template - Aula Completa.md" }
$templatePath = "$basePath\06 - Modelos e Templates\$templateName"

if (Test-Path $templatePath) {
    $conteudo = Get-Content $templatePath -Raw -Encoding UTF8
    $aulaId = "$Modulo.$NumeroAula"
    $conteudo = $conteudo.Replace('[Numero da Aula]', "Aula $aulaId")
    $conteudo = $conteudo.Replace('[Titulo da Aula]', $Titulo)
    $conteudo = $conteudo.Replace('[Modulo XX - Aula YY]', "Aula $aulaId")
    $conteudo = $conteudo.Replace('[Nome do Projeto Pratico]', $Titulo)
    $conteudo = $conteudo.Replace('modulo: "XX"', "modulo: `"$Modulo`"")
    $conteudo = $conteudo.Replace('aula: "XX.YY"', "aula: `"$aulaId`"")
} else {
    $conteudo = @"
---
title: "Aula $Modulo.$NumeroAula - $Titulo"
type: aula
modulo: "$Modulo"
aula: "$Modulo.$NumeroAula"
duracao: "10:00"
status: planejamento
tags:
  - aula
  - modulo$Modulo
---

# Aula $Modulo.${NumeroAula}: $Titulo

> **Status:** Planejamento  
> **Objetivo:** [Descreva o objetivo da aula aqui]

---

## Roteiro de Gravacao
"@
}

[System.IO.File]::WriteAllText($caminhoFinal, $conteudo, [System.Text.Encoding]::UTF8)
Write-Host "[OK] Aula criada com sucesso em: $caminhoFinal" -ForegroundColor Green
