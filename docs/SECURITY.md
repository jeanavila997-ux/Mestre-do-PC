# Política de Segurança

Não abra vulnerabilidades publicamente. Use o recurso **Report a vulnerability** do GitHub quando disponível.

## Regras do projeto

- A interface não deve enviar comandos PowerShell livres ao launcher.
- O launcher V10 aceita apenas comandos presentes em `v10/allowed-operations.json`.
- Comandos produzidos por Ollama, Claude ou outros modelos não são autorizados automaticamente.
- Operações administrativas devem ser revisadas e testadas antes de entrar no catálogo.
- Nunca publique tokens, credenciais, certificados, bancos de licença ou chaves privadas.

## MOD-VT — VirusTotal

- A consulta é **hash-first por padrão**: só o SHA-256 sai da máquina. O upload de arquivo (`vt scan file`) publica o arquivo no corpus público do VirusTotal de forma **irreversível** — a operação `vt_file_scan` fica **desativada** no catálogo.
- A credencial `VTCLI_APIKEY` vive apenas em `.env.local`. **Nunca** passar via `--apikey` em argumentos (vaza em `logs/audit/`, no `psQueue` e na lista de processos).
- O `vt_file_scan` exige confirmação dupla **e** ativação manual em `/gerenciar-comandos.html`, com autorização explícita do titular dos dados.
- O cache (`v10/data/vt-cache/`) e a cota (4 req/min, 500/dia) existem para evitar estouro de quota. Detalhes em `docs/VT-CLI.md`.
- Wi-Fi: `wifi_netsh_key_clear` mascara a senha na saída do launcher (o Mestre nunca exibe nem registra a senha real). Para ver a senha, o usuário roda o `netsh` manualmente no próprio terminal.

## Aviso

Este software executa operações de manutenção do Windows. Faça backup e revise ações classificadas como destrutivas antes do uso em produção.
