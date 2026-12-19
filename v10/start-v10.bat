@echo off
rem Mestre do PC V10 - inicia o launcher (se offline) e abre a janela app.
rem Fluxo novo: delega ao abre-mestre.vbs (oculto, janela app via Edge).
rem Mantido apenas como compatibilidade: o caminho oficial e
rem abrir "Mestre do PC.lnk" ou start-mestre-v10.ps1.
start "" /min wscript.exe "%~dp0abre-mestre.vbs"
exit /b 0
