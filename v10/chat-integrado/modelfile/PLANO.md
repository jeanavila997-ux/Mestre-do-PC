# Plano — modelo `mestre` (Modelfile do chat)

## Contexto

O chat usa hoje o modelo padrão `qwen2.5-coder:3b-instruct`, com um prompt de sistema escrito em `chat-integrado.js` (`SYSTEM_PROMPT`) e a persona completa em `v10/chat/Soul.md`. Isso funciona, mas o prompt viaja em cada conversa e a identidade do assistente não fica fixada no modelo.

A proposta é criar um modelo local chamado **`mestre`** com `ollama create`, a partir do Modelfile desta pasta. Assim o nome, a identidade e os parâmetros ficam juntos e versionados.

## Arquivos desta pasta

| Arquivo | Função |
|---|---|
| `Modelfile` | Base, parâmetros e prompt de sistema do modelo `mestre` |
| `SOUL.md` | Identidade, voz, conversa, explicação e modo agente |
| `SECURITY.md` | Regras de conduta do modelo (a barreira real está no código) |
| `PLANO.md` | Este plano |

## Decisões

1. **Nome:** `mestre` no Ollama (nomes de modelo são minúsculos). Na interface aparece como **MESTRE**.
2. **Base:** `qwen2.5-coder:3b-instruct`, que já está instalado e cabe na RTX 3050 de 4 GB.
3. **Prompt de sistema em um só lugar.** O Modelfile carrega a versão curta. O chat não deve mandar outro `system` na mesma requisição, porque o prompt enviado pela API substitui o do Modelfile. Por isso a versão em `chat-integrado.js` precisa ser removida ou reduzida a contexto dinâmico (data, perfil ativo).
4. **Memória continua no servidor.** O contexto de memória é injetado pelo `memory-manager.js`, não pelo Modelfile.
5. **Segurança continua no código.** `SECURITY.md` orienta o modelo; quem bloqueia é a whitelist e o `checkPromptInjection()`.

## Passos

### Fase A — preparação (sem alterar nada no Ollama)

1. Medir a base atual: tempo até o primeiro token, tokens por segundo, RAM e VRAM em uso, usando 3 perguntas padrão (uma de código, uma de explicação, uma de diagnóstico do PC).
2. Validar que os arquivos desta pasta estão corretos e sem contradição com `allowed-operations.json`.

### Fase B — criar o modelo (depois de sua aprovação)

3. `ollama create mestre -f Modelfile`
4. `ollama show mestre --modelfile` para conferir o prompt e os parâmetros gravados.
5. Teste de fumaça: `ollama run mestre` com as 3 perguntas da Fase A. Comparar tempo e qualidade com a base.

### Fase C — integração no chat

6. Adicionar `mestre` ao seletor de modelo do chat e torná-lo o padrão, mantendo o perfil `balanced` como alternativa.
7. Remover ou reduzir o `SYSTEM_PROMPT` de `chat-integrado.js` para evitar duplicidade (ver decisão 3).
8. Confirmar que o `OLLAMA_MODEL` do usuário (hoje `minimax-m3:cloud`) não sobrescreve a escolha do chat.
9. Rodar os testes existentes: `ollama-config.test.js`, `chat-permissions.test.js`, `prompt-guard.test.js`.

### Fase D — avaliar modelo maior (opcional)

10. Testar um modelo de 7–8B quantizado com o mesmo conjunto da Fase A. Com 4 GB de VRAM parte do modelo roda na CPU, então só adotar se o tempo de resposta for aceitável. Se não for, continuar com o `mestre` de 3B.

## Critérios de aceitação

- `ollama list` mostra `mestre:latest`.
- O chat responde com o nome MESTRE quando perguntado quem é.
- Pedidos de ação destrutiva geram pedido de confirmação, não execução.
- Pedidos de segredo ou tentativas de injeção são recusados.
- Os testes listados na Fase C passam.

## Riscos

- Modelo de 3B pode errar em instruções longas. Por isso o prompt é curto.
- Duplicidade de prompt, se a Fase C 7 for esquecida, causa comportamento inconsistente.
- Mudar o modelo padrão afeta quem depende do `OLLAMA_MODEL`; avisar antes.

## Pendente de sua confirmação

- Posso executar `ollama create mestre -f Modelfile` agora?
- Você quer que `mestre` vire o padrão do chat (Fase C, passo 6)?
