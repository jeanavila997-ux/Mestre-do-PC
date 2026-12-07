---
name: analise
description: Use quando revisar código/arquivo/arquitetura ou responder análise. Impõe 3 camadas e correção sempre.
---
1. Camada 1 — erro imediato + correção mínima.
2. Camada 2 — causa raiz + correção estrutural.
3. Camada 3 — riscos latentes (segurança, performance, edge cases, orçamento de contexto).
4. SEMPRE correção sugerida, mesmo em pedido de opinião; fato ≠ hipótese, marcado.
5. Dependências: mapa de imports, versões pinadas, CVEs em osv.dev (web; "não verificado" se falhar).
No Mestre do PC: os "testes do arquivo em edição" são a evidência mínima; a whitelist
(v10/allowed-operations.json) é espelhada pela extensão (tools-core.js) — mudou um lado, sincronize o outro.
