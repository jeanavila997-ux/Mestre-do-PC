$allowedOpsPath = Join-Path $PSScriptRoot '..\v10\allowed-operations.json'
$outputPath = Join-Path $PSScriptRoot 'mcp-skills.json'

$data = Get-Content $allowedOpsPath | ConvertFrom-Json
$items = @()

# Mapeamento direto de categorias do allowed-operations.json para categorias do app
$directMap = @{
  'Limpeza'      = 'mcp-limpeza'
  'Modelos'      = 'mcp-modelos'
  'Instalações'  = 'mcp-install'
  'Backup'       = 'mcp-backup'
  'Privacidade'  = 'mcp-privacidade'
  'Git'          = 'mcp-git'
  'Desempenho'   = 'mcp-perf'
  'Processos'    = 'mcp-perf'
  'Disco'        = 'mcp-disco'
  'Reparo'       = 'mcp-reparo'
  'Sistema'      = 'mcp-sistema'
  'Defender'     = 'mcp-privacidade'
  'Atualizações' = 'mcp-sistema'
  'Pesquisa'     = 'mcp-novos'
  'Ollama'       = 'mcp-modelos'
  'Tarefas'      = 'mcp-sistema'
  'Dados'        = 'mcp-novos'
  'Análise'      = 'mcp-novos'
  'Drivers'      = 'mcp-sistema'
  'Rede'         = 'mcp-rede'
}

# Mapeamento por palavra-chave para categoria "Outros"
$keywordMap = @{
  'limp'            = 'mcp-limpeza'
  'temp'            = 'mcp-limpeza'
  'cache'           = 'mcp-limpeza'
  'prefetch'        = 'mcp-limpeza'
  'lixeira'         = 'mcp-limpeza'
  'desativar_super' = 'mcp-perf'
  'reativar_super'  = 'mcp-perf'
  'encerrar'        = 'mcp-perf'
  'startup'         = 'mcp-sistema'
  'trim'            = 'mcp-disco'
  'pastas_gigantes' = 'mcp-disco'
  'hibernacao'      = 'mcp-sistema'
  'diagnostico_de_rede' = 'mcp-rede'
  'conectividade'   = 'mcp-rede'
  'velocidade_download' = 'mcp-rede'
  'flush'           = 'mcp-rede'
  'resetar_pilha'   = 'mcp-rede'
  'adaptadores'     = 'mcp-rede'
  'dns'             = 'mcp-rede'
  'ipv6'            = 'mcp-rede'
  'vpn'             = 'mcp-rede'
  'firewall'        = 'mcp-privacidade'
  'boot'            = 'mcp-sistema'
  'diagnostico'     = 'mcp-sistema'
  'relatorio'       = 'mcp-sistema'
  'checkup'         = 'mcp-sistema'
  'atualizacoes'    = 'mcp-sistema'
  'bios'            = 'mcp-sistema'
  'erro'            = 'mcp-sistema'
  'historico'       = 'mcp-sistema'
  'inventario'      = 'mcp-sistema'
  'software'        = 'mcp-sistema'
  'desligar'        = 'mcp-sistema'
  'reiniciar'       = 'mcp-sistema'
  'suspender'       = 'mcp-sistema'
  'hibernar'        = 'mcp-sistema'
  'energia'         = 'mcp-sistema'
  'branch'          = 'mcp-git'
  'clonar'          = 'mcp-git'
  'bloatware'       = 'mcp-privacidade'
  'anuncios'        = 'mcp-privacidade'
  'sugestoes'       = 'mcp-privacidade'
  'onedrive'        = 'mcp-privacidade'
  'experiencias'    = 'mcp-privacidade'
  'conteudo'        = 'mcp-privacidade'
  'segundo_plano'   = 'mcp-privacidade'
  'privacidade'     = 'mcp-privacidade'
  'restaurar'       = 'mcp-backup'
  'recuperacao'     = 'mcp-backup'
  'exportar'        = 'mcp-backup'
  'driver'          = 'mcp-sistema'
  'video'           = 'mcp-perf'
  'prioridade'      = 'mcp-perf'
  'sombras'         = 'mcp-perf'
  'temperatura'     = 'mcp-sistema'
}

function Get-McpCategory($op) {
  # Primeiro tenta mapeamento direto
  if ($directMap.ContainsKey($op.category)) {
    return $directMap[$op.category]
  }
  
  # Para "Outros", usa mapeamento por palavra-chave no ID
  $idLower = $op.id.ToLower()
  foreach ($kv in $keywordMap.GetEnumerator()) {
    if ($idLower.Contains($kv.Key)) {
      return $kv.Value
    }
  }
  
  # Default: mcp-sistema
  return 'mcp-sistema'
}

$categoryCounts = @{}

foreach ($op in $data.operations) {
  $mcpCat = Get-McpCategory $op
  
  if (-not $categoryCounts.ContainsKey($mcpCat)) {
    $categoryCounts[$mcpCat] = 0
  }
  $categoryCounts[$mcpCat]++
  
  $item = @{
    id = 'mcp__' + $op.id
    title = 'MCP: ' + $op.title
    category = $mcpCat
    body = 'Ferramenta MCP: ' + $op.title + "`n`nCategoria: " + $op.category + "`nDestructive: " + $op.destructive + "`n`nComando: " + $op.command
    tags = @('mcp', 'mestre-do-pc', $mcpCat.Replace('mcp-',''))
    pinned = $false
    created = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
    stats = @{ copies = 0; lastCopied = $null; views = 0 }
  }
  $items += $item
}

$export = @{
  version = 2
  exportedAt = [DateTimeOffset]::Now.ToString("o")
  source = 'Mestre do PC V11.1 - MCP Tools (categorized)'
  stats = @{}
  items = $items
}

$export | ConvertTo-Json -Depth 10 | Set-Content $outputPath -Encoding UTF8

Write-Output ('✅ MCP skills categorizadas: ' + $items.Count + ' skills em ' + $outputPath)
Write-Output ''
Write-Output '=== Distribuicao por categoria ==='
$categoryCounts.GetEnumerator() | Sort-Object Value -Descending | ForEach-Object {
  Write-Output ('  ' + $_.Key + ': ' + $_.Value + ' skills')
}
# SIG # Begin signature block
# MIIFuAYJKoZIhvcNAQcCoIIFqTCCBaUCAQExCzAJBgUrDgMCGgUAMGkGCisGAQQB
# gjcCAQSgWzBZMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMCEwCQYFKw4DAhoFAAQUQT2w/vhXziCOktEJjxKo5c+V
# WnCgggM6MIIDNjCCAh6gAwIBAgIQHxpG7WSDvp5GQZR6fj3RijANBgkqhkiG9w0B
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
# NwIBFTAjBgkqhkiG9w0BCQQxFgQU31znOuqfPEsbgw+pTxYsoMjSieUwDQYJKoZI
# hvcNAQEBBQAEggEAWWRUuLzSUUpehz3E2WYBN026fD7KMuihPF04D7YQJOGeK63C
# J256jjDGMDrIU3aqren7wdSxE55Jr7MKcsCtR2NqpOciL+GXAX0u4wfjPLxeKtpM
# Rb4/+5mpeVNCwP1MOiDMbov/jJzXHx/81CXVv7+XBch0N3BLLG60yQ2jlmFjoIq0
# dHue1UXEHTGcS6h9deLqQl/NTkkrSRkF94uvdQDmsUAUWAAxThlaZQ5PeXXmraAQ
# d07XNiBObM7o8BQlS/mejfj+V8SweljDJFlTHGbi3M2vxTj/LIGonOUqGj2u/BoA
# v8Kn/OkWqqqxr1QY4Q9fwf8KpO++9v3cfhMt2A==
# SIG # End signature block
