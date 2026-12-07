# RAG de interação do workspace

Implementação local para indexar interações, decisões, preferências autorizadas e documentos do workspace usando embeddings do Ollama.

## Componentes

- `workspace-rag.js`: chunking, geração de embeddings, persistência SQLite, busca por similaridade de cosseno e montagem de contexto.
- `agent-selector.js`: escolha auditável entre os perfis `fast`, `balanced`, `agent`, `coding`, `reasoning`, `dialogue` e `transcription`.

## Modelo

Por padrão usa `nomic-embed-text:latest`. Pode ser alterado com `WORKSPACE_EMBEDDING_MODEL`.

## Uso

Importe `indexWorkspaceDocument`, `searchWorkspace` ou `buildWorkspaceContext` em `api-routes.js` ou no fluxo do proxy Ollama. Importe `chooseAgent` antes de resolver o perfil/modelo da conversa.

## Privacidade

Não indexe segredos, tokens, credenciais, dados de saúde, dados financeiros ou outros dados sensíveis sem autorização explícita. O chamador deve aplicar classificação, consentimento e política de retenção antes da indexação.

## Exemplo de integração

```javascript
import { indexWorkspaceDocument, buildWorkspaceContext } from "./workspace-rag.js";
import { chooseAgent } from "./agent-selector.js";

await indexWorkspaceDocument({
  sourceType: "conversation",
  sourceId: conversa.id,
  title: conversa.titulo,
  content: mensagem.content,
  metadata: { role: mensagem.role, consent: true },
});

const rag = await buildWorkspaceContext(pergunta, { limit: 6, minScore: 0.30 });
const agent = chooseAgent(pergunta, { hasTools: true });
```
