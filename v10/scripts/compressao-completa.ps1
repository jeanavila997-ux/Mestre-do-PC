# Compressao de memoria + arquivos + WINSxS + TRIM + SMART (consolidado, requer admin)
'Resultado: 1) Memoria 2) CompactOS 3) WinSxS 4) TRIM 5) SMART' | Out-String | Write-Host
'== 1) Compressao de memoria (SysMain/MMAgent) =='
try {
  $mm = Get-MMAgent -EA Stop
  "MemoryCompression: $($mm.MemoryCompression) | PageCombining: $($mm.PageCombining)"
  if (-not $mm.MemoryCompression) {
    Set-MMAgent -MemoryCompression $true -EA Stop
    "MemoryCompression ATIVADA agora."
    "Depois: $((Get-MMAgent).MemoryCompression)"
  }
} catch { "falha MMAgent: $($_.Exception.Message)" }
'== 2) CompactOS (compressao de arquivos do sistema) =='
try {
  'Estado atual:'
  compact /compactos:query | Select-Object -Last 2
  'Aplicando compressao (idempotente, pode levar minutos):'
  compact /compactos:always | Select-Object -Last 3
} catch { "falha compact: $($_.Exception.Message)" }
'== 3) WINSxS (compactacao de componentes) =='
try { (Get-ChildItem "$env:WINDIR\WinSxS" -Recurse -EA 0 | Measure-Object Length -Sum).Sum / 1GB } catch {}
Dism.exe /Online /Cleanup-Image /StartComponentCleanup /NoPause | Select-Object -Last 4
try { (Get-ChildItem "$env:WINDIR\WinSxS" -Recurse -EA 0 | Measure-Object Length -Sum).Sum / 1GB } catch {}
'== 4) TRIM / SSD =='
defrag /C /T | Select-Object -First 10
'== 5) SMART =='
Get-PhysicalDisk | Select-Object FriendlyName,MediaType,@{N='GB';E={[math]::Round($_.Size/1GB,0)}},HealthStatus,OperationalStatus | Format-Table -AutoSize
Get-PhysicalDisk | Get-StorageReliabilityCounter | Select-Object DeviceId,Wear,Temperature,ReadErrorsTotal,WriteErrorsTotal,PowerOnHours | Format-Table -AutoSize
'FIM — relatorio concluido.'
