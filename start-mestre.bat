@echo off
rem Mestre do PC V10 - fluxo novo: janela app via Edge (sem console de manutencao).
rem O .bat por natureza abre um console por ~1 frame; o VBS roda totalmente oculto.
start "" /min wscript.exe "%~dp0v10\abre-mestre.vbs"
exit /b 0
