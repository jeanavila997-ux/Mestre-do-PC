@echo off
powershell -NoProfile -Command "Dism.exe /Online /Cleanup-Image /StartComponentCleanup | Select-Object -Last 3; defrag /AllVolumes /O | Select-Object -First 12; 'TAMANHO WINSXS FINAL: ' + [math]::Round((Get-ChildItem \"$env:WINDIR\WinSxS\" -Recurse -EA 0 | Measure-Object Length -Sum).Sum/1GB,2) + ' GB'" > "C:\Users\jeanc\AppData\Local\Temp\reparo.log" 2>&1
