---
description: Roda um diagnóstico somente leitura do Windows pelas tools MCP do Mestre do PC
---

Faça um diagnóstico **somente leitura** do PC usando as tools do MCP `mestre-do-pc`.

Pedido do usuário: $ARGUMENTS

Passos:

1. Verifique o launcher com a tool de status do Mestre.
2. Liste as operações disponíveis se precisar confirmar o id de alguma operação.
3. Use apenas operações não destrutivas de diagnóstico (CPU, memória, disco, rede, saúde do sistema).
4. Apresente os achados em português do Brasil, ordenados por severidade, e diga o que pode ser feito em seguida.

Não execute nenhuma correção sem confirmação explícita do usuário.
