# Canva MCP no Chat Integrado

O Chat Integrado conecta ao endpoint remoto `https://api.canva.com/connect/v1/mcp` com OAuth individual. A tela também mantém o atalho para abrir `canva.com/chat`; essa página continua sendo fornecida pelo Canva, enquanto as ferramentas MCP executam dentro do Mestre do PC. A integração usa a compatibilidade com Canva MCP e não representa endosso do Canva.

## Configuração inicial

1. No [Canva Developers](https://www.canva.com/developers/), crie um app e habilite Canva MCP.
2. Cadastre este Redirect URL no app:

   `http://127.0.0.1:7777/api/canva/callback`

3. Acrescente ao `.env.local` da raiz do projeto:

   ```dotenv
   MESTRE_CANVA_CLIENT_ID=seu_client_id
   MESTRE_CANVA_CLIENT_SECRET=seu_client_secret
   ```

4. Reinicie o launcher, abra **Ferramentas** no Chat Integrado, clique em **Conectar Canva** e autorize sua própria conta.

O Client Secret não deve ser enviado no chat nem incluído no Git. Os tokens OAuth ficam somente na memória do processo do launcher; ao reiniciá-lo, conecte a conta novamente. **Desconectar Canva** encerra a sessão em memória. Para revogar o consentimento, use as configurações de segurança da sua conta Canva.

## Criar um design

Com o Canva conectado, escreva no chat algo como “Crie um post para Instagram sobre ... no Canva” ou use **Criar no Canva**:

1. O Mestre pede confirmação e envia o briefing para `generate-design`.
2. As opções e seus links são apresentados; o usuário escolhe uma delas.
3. Após nova confirmação, `create-design-from-candidate` converte a opção escolhida em um design editável e retorna o link de edição.

O Mestre não escolhe uma opção automaticamente. As ferramentas remotas são descobertas do servidor Canva e ações que podem alterar a conta pedem confirmação. Ferramentas de leitura podem ser executadas diretamente.

## Limites e privacidade

- O acesso é iniciado pela pessoa conectada; não há indexação em segundo plano do Drive, designs, pastas ou kits de marca.
- Briefings e resultados retornados são exibidos e armazenados como mensagens na conversa do Mestre; eles seguem a configuração de sincronização de conversas do projeto. Não use dados, prompts, resultados ou recursos Canva para treinar, avaliar ou melhorar modelos externos.
- O link original **Abrir Canva Chat** continua disponível. O Mestre não incorpora nem replica a página `canva.com/chat`.
- O endpoint remoto, as ferramentas e limites podem mudar; a lista dinâmica de ferramentas é obtida do servidor em cada conexão.

Consulte a documentação oficial do [índice de páginas](https://www.canva.dev/docs/apps/llms.txt), das ferramentas [`generate-design`](https://www.canva.dev/docs/apps/mcp/tools/generate-design/), [`create-design-from-candidate`](https://www.canva.dev/docs/apps/mcp/tools/create-design-from-candidate/) e da [política de uso](https://www.canva.dev/docs/apps/mcp/usage-policy/).
