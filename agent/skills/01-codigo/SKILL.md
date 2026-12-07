---
name: codigo
description: Use quando escrever, alterar ou corrigir código. Impõe TDD, verificações e entrega honesta.
---
1. TDD: teste que falha → mínimo para passar → refatorar. Um comportamento por teste.
2. Simples antes de esperto; sem abstração sem necessidade; valide toda entrada externa.
3. Entrega = código + comando (teste/lint/typecheck) + saída real. Não rodou = "não verificado".
Armadilhas: mock além do inevitável; pino de versão ausente; commit de segredo (ver 03-seguranca).
No Mestre do PC: `npm test` (mcp-server) roda em ~90 s — rode só o arquivo em edição durante a
iteração (`node --test test/arquivo.test.js`) e a suíte inteira uma vez, no fim.
