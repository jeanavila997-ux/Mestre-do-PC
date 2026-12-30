<#
.SYNOPSIS
    Autoteste das automacoes do cofre, sem alterar o projeto real.
#>

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ("cofre-remoto-selftest-" + [guid]::NewGuid().ToString("N"))

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) {
        throw $Message
    }
}

try {
    New-Item -ItemType Directory -Path `
        (Join-Path $testRoot "scripts"), `
        (Join-Path $testRoot "01 - Modulos e Aulas\Modulo 03 - Teste"), `
        (Join-Path $testRoot "06 - Modelos e Templates") -Force | Out-Null

    Copy-Item "$projectRoot\scripts\nova-aula.ps1", "$projectRoot\scripts\compilar-notebooklm.ps1" -Destination "$testRoot\scripts"
    Copy-Item "$projectRoot\06 - Modelos e Templates\Template - Aula Completa.md", "$projectRoot\06 - Modelos e Templates\Template - Aula Pratica (Mao na Massa).md" -Destination "$testRoot\06 - Modelos e Templates"

    & "$testRoot\scripts\nova-aula.ps1" -Modulo 03 -NumeroAula 01 -Titulo "Introducao a IA" -Tipo completa
    & "$testRoot\scripts\nova-aula.ps1" -Modulo 03 -NumeroAula 02 -Titulo "Projeto Pratico" -Tipo pratica
    & "$testRoot\scripts\compilar-notebooklm.ps1" -Modulo 03

    $complete = Get-Content -Raw "$testRoot\01 - Modulos e Aulas\Modulo 03 - Teste\Aula 03.01 - Introducao a IA.md"
    $practical = Get-Content -Raw "$testRoot\01 - Modulos e Aulas\Modulo 03 - Teste\Aula 03.02 - Projeto Pratico.md"
    $compiled = Get-Content -Raw -Encoding UTF8 "$testRoot\04 - Gemini e NotebookLM Studio\Fontes Preparadas\Fonte_Compilada_Modulo_03.md"

    Assert-True ($complete.Contains('title: "Aula 03.01 - Introducao a IA"')) "Titulo da aula completa incorreto."
    Assert-True ($practical.Contains('aula: "03.02"')) "Metadado da aula pratica incorreto."
    Assert-True (-not $complete.Contains("[Numero da Aula]")) "Placeholder permaneceu na aula completa."
    Assert-True (-not $practical.Contains("[Modulo XX - Aula YY]")) "Placeholder permaneceu na aula pratica."
    Assert-True (-not $compiled.Contains("[[")) "Compilado ainda possui wikilinks."
    Assert-True (-not $compiled.Contains("MultimÃ")) "Compilado possui texto corrompido."

    Write-Host "[OK] Autoteste concluido." -ForegroundColor Green
}
finally {
    $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
    $resolvedTempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())

    if ($resolvedTestRoot.StartsWith($resolvedTempRoot, [StringComparison]::OrdinalIgnoreCase) -and [IO.Directory]::Exists($resolvedTestRoot)) {
        [IO.Directory]::Delete($resolvedTestRoot, $true)
    }
}
