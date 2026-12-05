# Memória do Mestre do PC

O `v10/memory-manager.js` é a única camada de persistência de memórias. Desktop, mobile, launcher e MCP usam essa API; consumidores não devem acessar o SQLite diretamente.

## Armazenamento

- Banco principal: `v10/data/memories/memories.db` (ou `MESTRE_MEMORY_DB`).
- Migração: no primeiro uso, `chat-memories.json` é copiado para um backup e importado de forma idempotente; a tabela `memorias` do antigo `mestre-chat.db` também é consolidada.
- Portabilidade: `/memories/export?format=json` gera o backup restaurável.
- Exclusões são lógicas e registradas em `memory_audit`.

## Contrato

Campos obrigatórios: `scope`, `type`, `title`, `content`, `userId`, `importance`, `source`, datas e status.

Escopos:

- `global`: visível para todos os contextos autorizados;
- `user`: somente para o mesmo `userId`;
- `project`: exige o mesmo `userId` e `projectId`;
- `agent`: exige o mesmo `userId` e `agentId`;
- `session`: exige o mesmo `userId` e `sessionId`.

Tipos válidos: `conversation`, `command`, `context`, `note`, `diagnostic`, `config`, `preference`, `decision`, `task` e `fact`.

## Fluxo do chat

Antes de cada chamada local ao Ollama, o launcher busca um contexto ranqueado e limitado a 4.000 caracteres. Depois da resposta, o cliente chama o extrator conservador. Saudações, texto transitório e possíveis credenciais não são salvos automaticamente.

## APIs

- `POST /memories/create`
- `GET /memories/list`
- `GET /memories/get/:id`
- `PUT /memories/update/:id`
- `DELETE /memories/delete/:id`
- `GET /memories/search`
- `GET /memories/context`
- `POST /memories/extract`
- `GET /memories/export`
- `POST /memories/import`
- `GET /memories/stats`

Todas as rotas reutilizam a autenticação do launcher.
