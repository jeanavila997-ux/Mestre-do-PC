# SerpApi — busca web e threat intelligence

Integração do Mestre do PC com a [SerpApi](https://serpapi.com/), que devolve resultados
estruturados do Google, Google News, Bing, DuckDuckGo e Google Scholar.

Casos de uso: OSINT, monitoramento de marca, descoberta de domínios parecidos
(clone/phishing), páginas indexadas com credenciais expostas e acompanhamento de
incidentes. Referência oficial: [Cyber Threat Intelligence](https://serpapi.com/use-cases/cyber-threat-intelligence).

A integração não envia arquivos nem executa código: apenas faz consultas HTTP e
devolve JSON. Cada busca consome 1 requisição da cota do plano.

## Instalação

1. Crie a conta e copie a chave em <https://serpapi.com/users/sign_up>.
   O plano free dá 250 buscas/mês; planos e formas de pagamento em
   <https://serpapi.com/payment-methods>.
2. Cole a chave em `.env.local` (nunca no `.env.example`, que é versionado):

   ```dotenv
   SERPAPI_KEY=sua_chave_aqui
   ```

   A chave também pode vir da variável de ambiente `SERPAPI_KEY`; o ambiente tem
   prioridade sobre o arquivo.
3. Reinicie o launcher para o catálogo MCP recarregar:

   ```powershell
   pwsh scripts/restart-launcher.ps1
   ```

Não é necessário instalar pacote npm: o cliente usa apenas `fetch` nativo do Node 22.

## Tools MCP

| Tool | Cota | O que faz |
|---|---|---|
| `serpapi_account` | não consome | Plano, saldo e uso mensal da conta |
| `serpapi_search` | 1 busca | Google web (10 resultados, `gl=br`, `hl=pt-br`) |
| `serpapi_news` | 1 busca | Google News (10 resultados, `gl=br`, `hl=pt-br`) |

As tools recebem só `query`. A saída é um JSON enxuto com `title`, `link`, `snippet`,
`date`/`source` quando existirem, além de `total_results`, `answer_box` e
`knowledge_graph` quando a SerpApi os devolver.

## CLI

```powershell
npm run serp -- --account
npm run serp -- -q "site:pastebin.com \"aws_access_key\""
npm run serp -- -q "energia solar" -e google_news
npm run serp -- -q "teste" --dry-run          # monta a URL sem chamar a API
npm run serp -- -q "teste" --json             # resposta bruta da SerpApi
```

Opções: `-e/--engine` (`google`, `google_news`, `bing`, `duckduckgo`,
`google_scholar`), `-n/--num` (1–100), `--gl`, `--hl`, `--tbs` (ex.: `qdr:d`),
`--device` (`desktop`, `mobile`, `tablet`), `--account`, `--json`, `--dry-run`.

## Exemplos de threat intelligence

```text
site:pastebin.com "api_key"
inurl:wp-content "db_password"
intitle:"index of" "backup.sql"
"minha-empresa.com" -site:minha-empresa.com
"marca" (login OR "sign in") -site:marca.com
```

Interpretação: resultados fora do domínio oficial com a marca no título/URL são
candidatos a clone/phishing; trechos com credenciais pedem confirmação manual antes
de qualquer ação. O Mestre apenas lista o que o buscador indexou — não acessa nem
valida as páginas.

## Privacidade e limites

- A consulta (texto e filtros) é enviada à SerpApi e ao buscador escolhido. Não use
  dados sensíveis de terceiros sem base legal.
- A chave fica em `.env.local` e não é impressa: `--dry-run` mostra `api_key=***`.
- Erros `401` = chave inválida; `429` = cota/limite de requisições; o cliente devolve
  a mensagem da SerpApi sem expor a chave.
- `num` acima do plano pode ser truncado pela própria SerpApi.

## Verificação rápida

```powershell
npm run serp -- --account
npm run serp -- -q "Mestre do PC" --dry-run
node --test test/serpapi.test.mjs
```
