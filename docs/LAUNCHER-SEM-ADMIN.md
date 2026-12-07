# Launcher sem administrador (UAC por operação)

## O que mudou

| Antes | Agora |
|---|---|
| A tarefa `MestreDoPC_Admin_Launcher` subia o launcher como administrador (`RunLevel Highest`). Todo comando rodava como admin, sem perguntar. | A tarefa sobe o launcher como usuário comum (`RunLevel Limited`). |
| Comando marcado `requerAdmin` com o launcher sem admin era recusado ("precisa de administrador"). | O comando abre uma janela do PowerShell com o pedido do UAC. Você clica **Sim** e ele roda naquela janela. |
| Qualquer programa do seu usuário que conseguisse o token de sessão do painel rodava comandos como admin, sem UAC. | Esse programa só roda comandos como usuário comum. Para admin, o Windows sempre mostra o UAC. |

Os ~650 comandos que não precisam de admin funcionam igual, sem janela nova.

## Como fica no dia a dia

- Comando comum: igual a antes, o resultado aparece no painel.
- Comando de admin (41 hoje: SFC, DISM, limpar Temp do Windows, firewall, serviços...):
  1. o painel mostra 🛡️ "Janela de administrador aberta (UAC)";
  2. o Windows pede o UAC ("Windows PowerShell quer fazer alterações");
  3. a janela mostra o nome do comando no título e o resultado;
  4. aperte Enter para fechar.
- Recusou o UAC: o painel mostra falha, nada roda.
- Pedido pelo MCP/IA: a aprovação no painel continua valendo para destrutivos e, depois dela, ainda vem o UAC.

O UAC mostra "Windows PowerShell", não o nome do comando. Se um UAC aparecer sem você ter pedido nada no Mestre, clique **Não**.

## Como atualizar um PC já instalado

A tarefa antiga continua como admin até ser registrada de novo. No PowerShell **como administrador**, na pasta do Mestre:

```powershell
Set-Location "C:\Users\Jean\Copilot\Code\Projects\Mestre-do-PC"
pwsh -NoProfile -File scripts\Register-MestreTask.ps1 -InstallDir (Get-Location).Path
pwsh scripts\restart-launcher.ps1
Invoke-RestMethod http://127.0.0.1:7777/ping   # deve mostrar admin = False
```

Rodar `scripts\ativar-atualizar-tudo.ps1` também resolve: ele registra a tarefa Limited antes de subir o launcher e nunca sobe o launcher direto da janela de administrador.

Para voltar ao modo antigo (não recomendado): troque `-RunLevel Limited` por `-RunLevel Highest` em `scripts\Register-MestreTask.ps1` e rode os comandos acima. O launcher avisa no console e grava `launcher-elevado` no log de auditoria quando roda como admin.

## Comandos de admin ainda sem marcação

Algumas operações precisam de admin mas não estão marcadas `requerAdmin` no catálogo (ex.: firewall, reiniciar serviço, trocar DNS). Sem a marcação elas falham por permissão e o painel avisa para marcar o comando. A marcação é uma edição em `v10/allowed-operations.json` e depende da sua confirmação.

## Detalhes técnicos

- `v10/elevacao.js`: `precisaUac(op, isElevated)` e `comandoComUac(cmd, titulo)`.
- O comando vai para a janela elevada em `-EncodedCommand` (UTF-16LE base64), sem arquivo em `%TEMP%`, para nenhum processo trocar o script entre a escrita e a execução como admin.
- O launcher devolve o código 10 (`aberto_como_admin`), o mesmo de `scripts/admin-tools.ps1`.
- Testes: `v10/elevacao.test.mjs` (no CI; o teste de sintaxe do PowerShell só roda no Windows).
