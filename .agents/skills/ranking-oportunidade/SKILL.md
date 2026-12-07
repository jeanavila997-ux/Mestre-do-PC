---
name: ranking-oportunidade
description: Pontua de 0 a 10 candidatos a MVP substituto de apps descontinuados (dor, monetização, brecha e viabilidade) e ranqueia com justificativa. Use ao caçar apps saindo de linha ou comparar oportunidades de produto.
---

# Ranking de oportunidade

Ranqueia candidatos a MVP substituto de apps descontinuados. Cada candidato recebe quatro notas de 0 a 10, uma média ponderada e a justificativa de cada nota.

## Critérios e pesos

| Critério | Peso | Como pontuar |
|---|---|---|
| `dor` | 0,30 | 0 = ninguém sente falta. 5 = incômodo recorrente. 10 = trava o trabalho ou a receita do usuário. |
| `monetizacao` | 0,30 | 0 = ninguém paga por nada parecido. 5 = paga por alternativas caras ou com ressalvas. 10 = há cobrança recorrente comprovada em substitutos. |
| `brecha` | 0,25 | 0 = substitutos cobrem bem. 5 = cobrem parcialmente. 10 = nenhum substituto cobre o caso (ex.: migração de dados). |
| `mvp` | 0,15 | Viabilidade, em que nota alta = esforço baixo. 0 = meses e integrações difíceis. 5 = algumas semanas. 10 = poucos dias com a stack existente. |

## Entrada

Um arquivo JSON com a lista de candidatos. Os quatro critérios são obrigatórios; `justificativas` é opcional e recomendado.

```json
[
  {
    "nome": "Exemplo de app descontinuado",
    "dor": 7, "monetizacao": 6, "brecha": 8, "mvp": 5,
    "justificativas": {
      "dor": "Usuários relatam perda de histórico (fonte: a confirmar)",
      "brecha": "Nenhum substituto importa o formato antigo"
    }
  }
]
```

## Como rodar

```
node v10/ranking-oportunidade.js candidatos.json 3
```

O segundo argumento é o `top` (quantos manter). Sem ele, o ranking completo sai ordenado por nota, com desempate alfabético. A saída é JSON, com `nota` e `detalhes` por critério.

Testes do módulo: `node --test v10/ranking-oportunidade.test.mjs`.

## Regras de uso

- Nota sem evidência é estimativa. Marque como tal na justificativa, em vez de apresentá-la como fato.
- Não busque dados na web dentro desta habilidade. Se a pontuação depender de fatos atuais (datas de encerramento, preços de concorrentes), verifique na fonte oficial antes de pontuar.
- A habilidade é local: não envia nada para serviços externos e não altera arquivos do projeto.
- Ranking não substitui validação. Antes de construir o MVP do primeiro colocado, confira se a demanda foi validada e se há funil de conversão pronto para vender.
