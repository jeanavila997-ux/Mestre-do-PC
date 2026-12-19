' Mestre do PC V10 - clicar aqui abre a janela APP (nenhuma janela preta aparece)
Set sh = CreateObject("WScript.Shell")
cmd = "powershell -NoProfile -ExecutionPolicy Bypass -File """ & Replace(WScript.ScriptFullName, "abre-mestre.vbs", "abre-mestre.ps1") & """"
sh.Run cmd, 0, False
