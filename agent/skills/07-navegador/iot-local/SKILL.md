---
name: controlar-iot-local-mestre
description: Use para dispositivos do próprio usuário (TV, tomada, lâmpada, painel local) com interface web. Requer canal com ação (act ou extensão do Mestre).
---
Limites
- Só dispositivos declarados como do usuário; exija nome + URL/IP exato + estado desejado.
- Sem varredura de portas, descoberta invasiva ou tentativa de credencial. Allowlist por DESTINO EXATO (allowedUrlPattern por host: `http://192.168.1.50:*/*` — wildcard de sub-rede e regex são rejeitados).
- Controle via navegador ≠ diagnóstico Wi-Fi: rede do Windows é domínio da whitelist do Mestre (wifi_netsh_*, operações de rede). Sem app/nuvem proprietária? Declare inviabilidade.

Execução
1. Snapshot → leia estado atual → apresente dispositivo+URL+estado atual+alteração → aguarde confirmação (guard).
2. Snapshot novo → aja pelo uid atual (nunca coordenadas) → execute SÓ o confirmado → aguarde UI → snapshot de verificação.
3. UI não confirmou = "resultado não confirmado"; não repita o mesmo clique indefinidamente (máx. 1 retry, depois pare e reporte).

- Alto risco bloqueado (restore, firmware, senha do roteador, WPA, port-forward, exposição à internet) = fluxo administrativo separado, fora do agente.
- Logs nunca contêm senha, cookie ou token.
- Próximo passo recomendado no app: adaptador Home Assistant/Matter como principal; navegador como fallback.
