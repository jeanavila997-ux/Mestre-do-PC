# Mestre do PC — Backlog ativo de melhorias

> Único arquivo de sugestões abertas. Substitui o relatório `sugestões/melhorias`
> (auditoria 12/2026, cujos achados de dependências estavam desatualizados:
> `mysql2` é usado em `mcp-server/db/connector.js` e `v10/chat-integrado/mysql-sync.js`;
> `@qwen-code/cua-sdk` é usado em `scripts/install-computer-use.js`).
> Revisão de 18/12/2026: itens já implementados foram excluídos da pasta.

## Encerrados nesta revisão (18/12/2026) — registro para rastreabilidade

| Sugestão | Estado que a tornou obsoleta |
|---|---|
| Integração de voz TTS+STT | Implementada: `v10/chat-integrado/kokoro-voice.js`, `voice-output.js` (+ testes em `mcp-server/test`); STT já ativo via `mcp-server/audio-transcriber.js` |
| App de memória (SQLite) | Implementado: `v10/memory-manager.js` usa `node:sqlite` (migração `chat-sqlite-v1`), grupo `memory` completo no MCP |
| `chat.tsx` (mockup redesign) | Órfão: sem build React no repo e sem referência; o redesign virou `v10/chat-integrado/` |
| Correção Whisper/Docker | Histórico; a informação correta já vive em `mcp-server/WHISPER-README.md` e `docs/transcricao-audio-whisper.md` |

## Abertos

1. **Ativar a camada de segurança v1.1.1** — `sugestoes/security-v1.1.1/` é módulo de
   *staging* (47 testes passando) que nada importa; migração em seu README §Migração
   (copiar para `mcp-server/security/`). Último passo concreto pendente do adendo v1.1.0.
2. **Tokens obrigatórios** — tornar `MESTRE_EXTENSION_TOKEN` / `MESTRE_NPP_TOKEN`
   exigidos nos endpoints quando a extensão/NPP estiverem habilitados; verificar também
   o "Modo Livre" (opt-in via `MESTRE_MODO_LIVRE=1`) com confirmação explícita adicional.
3. **SECURITY.md** — documentar diretrizes de segurança, deploy e CI/CD (GitHub Actions)
   no README ou `docs/`. Não existe hoje.
4. **Modularizar `v10/launcher.js`** (~88 KB, HTTP + execução + roteamento em um arquivo);
   extrair handlers e centralizar a lógica duplicada de `checkPromptInjection`.
5. **Containerização (opcional)** — Dockerfile/compose para v10 + mcp-server. Avaliar se
   vale o esforço num ambiente single-machine Windows: só fazê-lo se forem exigidos testes
   reproduzíveis em CI.
6. **Unificar as cópias** do projeto (`Programas\` ↔ `Copilot\Code\Projects\`) na de
   `Programas\` — divergências mapeadas em 18/12/2026.
