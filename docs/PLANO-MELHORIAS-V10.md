# Plano de melhorias — Mestre do PC V10/V11

Diagnóstico feito por leitura do código (nenhuma alteração de código nesta etapa). Versão do launcher: 11.2.1.

## 1. Diagnóstico (fatos verificados)

| Área | Situação encontrada |
|---|---|
| Tela principal (`v10/index.html`, ~181 KB) | 5 abas (Início, Comandos, Rede, Segurança, IA & Dev), sidebar de categorias, 54 `onclick` inline. Cabeçalho com ~12 botões na mesma linha (PowerShell, OpenCode, Grok CLI, Copilot, Claude, Agentes CLI, IA Local, Instalar App, Parar…). |
| Chat | Tela própria em `v10/chat-integrado/chat-integrado.html` (2.773 linhas, 96 funções). Tem streaming, anexos, microfone, seletor de modelo, histórico e exportação. Não encontrei edição de mensagem nem "regenerar". |
| Chat duplicado | `v10/chat/chat-module.js` (58 KB) e `v10/chat/` parecem não ser carregados pela tela principal, só por `example-integration.html`. Confirmar antes de remover. |
| Comandos | 491 operações, 110 marcadas como destrutivas. Categorias com nomes inconsistentes ("Administração" e "Administração Local"; "Destrutiva" é categoria além da flag). 61 comandos caem em "Outros". |
| Arquivos de apoio | `allowed-operations.json.bak` (338 KB) e `chat-skills.json.bak-20261206-2134` ao lado dos originais. |
| Banco de dados | `data/mestre-chat.db-wal` com 2,5 MB, muito maior que o `.db` (80 KB). `memories.db-wal` com 1,6 MB. O WAL não está sendo consolidado, o que piora leituras e ocupa disco. |
| Acessibilidade | Boa base: `lang="pt-BR"`, viewport, `aria-label` em 7 pontos, imagens com `alt`. Faltam rótulos em vários botões só com ícone. |
| Modelos | Perfis em `mcp-server/model-profiles.json`: `fast`, `balanced` (padrão), `agent`. Padrão atual: `qwen2.5-coder:3b-instruct` (local), com fallback em nuvem (`qwen3.5:cloud`, `deepseek-v4-flash:cloud`). A variável `OLLAMA_MODEL` do usuário ainda aponta para `minimax-m3:cloud`, então o perfil e a variável estão em conflito. |
| Ambiente | `OLLAMA_*` já ajustadas (flash attention, KV q8_0, 1 modelo carregado). Ollama sobe pelo atalho, mas a RAM livre fica entre 4 e 5 GB com navegador e OpenCode abertos. |

## 2. Chat (prioridade alta)

1. **Mensagem de erro clara e ação de retry.** Hoje as falhas de Ollama, cota ou timeout precisam ser entendidas pelo usuário. Mostrar causa em linguagem simples e um botão "Tentar de novo" no próprio balão.
2. **Editar e regenerar.** Permitir editar uma mensagem do usuário e regenerar a resposta da IA a partir dali. Hoje não há nenhum dos dois.
3. **Parar geração de forma confiável.** O botão de parar existe (`btnStop`). Garantir que o `AbortController` também cancele o pedido no launcher, para não consumir RAM/GPU à toa.
4. **Indicador de contexto.** Mostrar quantos tokens do `num_ctx` estão em uso (já existe `tokens/contexto` no código). Evita respostas truncadas sem aviso.
5. **Seletor de modelo na própria conversa.** Trocar de perfil (Rápido, Equilibrado, Agente) sem sair do chat, com o modelo ativo sempre visível no topo.
6. **Renderização de código.** Destaque de sintaxe real (hoje só há 2 ocorrências) e botão "copiar código" em cada bloco.
7. **Histórico pesquisável e organizado.** Agrupar por data, fixar conversas e renomear. Já existe busca (`convSearch`); melhorar o agrupamento.
8. **Atalhos.** Enter envia, Shift+Enter quebra linha, Esc para, Ctrl+K busca conversas, Ctrl+N nova conversa. Listar os atalhos num painel `?`.
9. **Anexos.** Mostrar pré-visualização antes de enviar e limite de tamanho visível.
10. **Confirmação para comandos destrutivos vindos do chat.** Quando o modelo sugerir uma das 110 operações destrutivas, exigir aprovação explícita com o nome da operação em destaque.

## 3. Modelos de IA

- **Local padrão:** `qwen2.5-coder:3b-instruct` para o perfil Equilibrado (já instalado, cabe na RTX 3050 de 4 GB).
- **Local rápido:** o mesmo modelo no perfil Rápido, com `num_predict` menor.
- **Agente:** avaliar um modelo local de 7–8B quantizado para o perfil Agente. Com 4 GB de VRAM ele roda parcialmente na CPU, então testar tempo de resposta antes de adotar.
- **Nuvem como fallback:** manter `qwen3.5:cloud` e `deepseek-v4-flash:cloud`, com aviso visível na conversa quando o fallback for usado.
- **Ação:** alinhar `OLLAMA_MODEL` do usuário com o perfil padrão, para não haver duas fontes de verdade.

## 4. Comandos e menu

1. **Reorganizar categorias.** Unificar "Administração" e "Administração Local". Tirar "Destrutiva" da lista de categorias e deixá-la como filtro transversal (flag `destructive`).
2. **Eliminar "Outros".** Classificar os 61 comandos nas categorias existentes.
3. **Busca e favoritos no menu.** Busca por nome e descrição, filtro por categoria e fixação de comandos mais usados.
4. **Menu de agentes CLI.** Os 6 botões do cabeçalho (OpenCode, Grok, Copilot, Claude, PowerShell, Agentes CLI) podem virar um único menu "Abrir no terminal". Liberar espaço no cabeçalho.
5. **Limpar `.bak`.** Mover os arquivos `.bak` para uma pasta de backup fora do projeto.

## 5. Listas e usabilidade

1. **Fila de comandos.** Mostrar estado por item (na fila, executando, concluído, erro) e permitir reordenar ou cancelar. Hoje o launcher limita a 3 jobs simultâneos, então a fila precisa ser visível.
2. **Estados vazios e de carregamento.** Mensagens úteis quando o launcher está offline (já existe o aviso em Início) e placeholders nas listas enquanto carregam.
3. **Painel de status do ambiente.** Cabeçalho com CPU, RAM livre, Ollama e MCP sempre visíveis, com cor de alerta quando RAM livre cair abaixo de 2 GB.
4. **Rótulos para botões só com ícone.** Garantir `aria-label` e `title` em todos.
5. **Modo compacto** para telas menores e uso no celular (`v10/mobile/` já existe; alinhar o chat com ele).

## 6. Design

1. **Sistema de tokens.** Centralizar cores, espaçamento e raios em variáveis CSS (já há tema claro/escuro; garantir que ambos usem as mesmas variáveis).
2. **Hierarquia do cabeçalho.** Um botão primário ("IA Local") e um menu para o resto.
3. **Contraste.** Revisar contraste de texto secundário e de estados (`data-tone`) nos dois temas.
4. **Ícones consistentes.** Usar o mesmo conjunto de ícones em todo o app (hoje misturam emoji e texto).

## 7. Infraestrutura e manutenção

1. **Consolidar os bancos SQLite.** Rodar checkpoint do WAL (`PRAGMA wal_checkpoint(TRUNCATE)`) quando o app estiver parado, e avaliar intervalo automático. Fazer backup antes.
2. **Remover código morto.** Confirmar se `v10/chat/` é usado; se não, mover para `docs/arquivo/`.
3. **Testes da UI.** Hoje a suíte cobre o launcher e o MCP, não a tela. Adicionar testes de fumaça do chat (enviar, parar, trocar modelo).
4. **Caminhos hardcoded.** `AGENTS.md` cita caminhos de outra cópia (`C:\Users\Jean\...`), e o atalho usa `C:\Users\jeanc\...`. Unificar em `MESTRE_PROJETO_PATH`.
5. **Tarefa do watchdog.** A tarefa `MestreDoPC_Watchdog` aponta para `C:\Users\Jean\Copilot\...`. Confirmar qual cópia deve ser a oficial.

## 8. Ordem sugerida

| Fase | Itens | Por quê |
|---|---|---|
| 1 (rápida, baixo risco) | Checkpoint do WAL; alinhar `OLLAMA_MODEL`; `.bak` fora do projeto; atalhos de teclado no chat | Ganho imediato sem mudar comportamento |
| 2 (chat) | Erros claros com retry; editar e regenerar; parar de verdade; indicador de contexto; seletor de modelo no chat | Maior impacto no uso diário |
| 3 (comandos) | Reclassificar categorias; busca e favoritos; menu de agentes CLI; confirmação para destrutivos | Reduz risco e atrito |
| 4 (design e listas) | Tokens CSS; cabeçalho enxuto; estados de fila; contraste | Acabamento |
| 5 (manutenção) | Testes de fumaça da UI; remoção de código morto; unificar caminhos | Evita regressão nas fases anteriores |

## 9. Riscos e pontos a confirmar

- Editar `v10/allowed-operations.json` exige sua confirmação (regra do `AGENTS.md`). Isso afeta a fase 3.
- Mudar o schema do banco do chat precisa de migração e backup antes.
- Não testei a interface no navegador nesta análise; os achados vêm do código. Antes de implementar, vale rodar a tela e confirmar cada item de chat.

## 10. Perguntas para você

1. O chat deve priorizar o modelo local (Ollama) ou a nuvem por padrão?
2. Você quer que eu implemente a fase 1 agora?
3. Quais comandos destrutivos você usa de fato? Isso define quais aprovações valem a pena manter.
