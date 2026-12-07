# -*- coding: utf-8 -*-
# startup.py — Mestre do PC (demo sob demanda).
# Sem MESTRE_NPP_DEMO=1, não faz nada: os comandos ficam em
# Plugins > Python Script > Scripts > MestreDoPC.py
import json
import os
import urllib.request

LAUNCHER_URL = os.environ.get("MESTRE_BASE_URL", "http://127.0.0.1:7777").rstrip("/")
TOKEN = os.environ.get("MESTRE_NPP_TOKEN", "")

def _log(msg):
    try:
        with open(os.path.join(os.environ.get("TEMP", ""), "mestre-npp-startup.log"), "a", encoding="utf-8") as f:
            f.write(msg + "\n")
    except Exception:
        pass

_log("startup carregado; DEMO=" + os.environ.get("MESTRE_NPP_DEMO", ""))

if os.environ.get("MESTRE_NPP_DEMO", "") == "1":
    DEMO_CMD = "Get-Process | Sort-Object WS -Descending | Select-Object -First 5"
    try:
        _log("chamando /npp")
        req = urllib.request.Request(
            LAUNCHER_URL + "/npp",
            data=json.dumps({
                "action": "explain_code",
                "payload": {"text": DEMO_CMD, "language": "powershell"},
            }).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "X-Mestre-Client": "notepad-plus-plus",
                "X-Mestre-Session": TOKEN,
                "X-Mestre-Npp-Token": TOKEN,
            },
        )
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        saida = data["output"] if data.get("success") else "Erro do servidor: " + str(data.get("error", "?"))
        _log("resposta: " + str(saida)[:60].replace("\n", " "))
    except Exception as e:  # noqa: BLE001 — mostra qualquer falha no doc
        saida = "Falha ao chamar Mestre do PC: " + str(e)
        _log("EXCECAO: " + str(e))

    _log("escrevendo arquivo de resposta")
    try:
        destino = os.path.join(os.environ.get("TEMP", ""), "mestre-npp-demo.md")
        with open(destino, "w", encoding="utf-8") as f:
            f.write("Resposta do Mestre do PC (demo)\n\n")
            f.write("```\n" + DEMO_CMD + "\n```\n\n")
            f.write(saida + "\n")
        _log("arquivo pronto: " + destino)
    except Exception as e2:  # noqa: BLE001 — diagnostico
        _log("EXCECAO gravando: " + str(e2))
