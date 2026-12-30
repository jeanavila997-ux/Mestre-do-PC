# Relatorio Wi-Fi PRO — 2026-12-28 01:16

- Host: NITRO | Interface: Wi-Fi | Script v2.0.0 (somente leitura)
- SSID: Casa_5G | Banda: 5 GHz | Canal: 149 | Sinal: 57% (~-72 dBm est.)
- Taxas: Rx 432 / Tx 288 Mbps | Radio: 802.11ax | Driver: 24.70.0.3
- Gateway 192.168.1.1: media 1.2 ms, perda 0%
- Seguranca: WPA2-Personal /  — nivel ok

## Recomendacoes
- **[media] Canal: 149 -> 153** — Sugerido 153. Canal 149 tem 1 BSSID(s); canal 153 tem 0. Aplique no roteador.
- **[info] Largura: 80 MHz** — Canal 149-165 comporta no maximo 80 MHz (a faixa so tem 100 MHz uteis). Largura atual estimada: provavel 80 MHz (2 streams, estimativa pela taxa).
- **[alta] Sinal fraco (57%)** — Aproxime o PC do roteador, remova obstaculos ou reposicione antenas; sinal baixo derruba MCS e throughput.
- **[info] Seguranca: sem risco critico** — WPA2-Personal adequado; se roteador e clientes suportarem, considere WPA2/WPA3 transicional ou WPA3 (protege contra offline dictionary attack). Adaptador suporta PMF (802.11w): ative "Protected Management Frames" no roteador para mitigar deauth attacks. Desative WPS no roteador (PIN brute-force). Nenhuma senha foi lida ou gravada por este script.
- **[info] Driver 24.70.0.3** — Fonte: Get-NetAdapter. Status: serie 24.x (heuristica: recente). Em caso de instabilidade, baixe o driver mais recente do fabricante (Intel/Killer).

## Privacidade
Este relatorio contem SSID/BSSID, que podem revelar sua localizacao em bases publicas (ex.: Wigle). Nao publique sem anonizar.
