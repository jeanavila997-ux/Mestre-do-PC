// Ranking de oportunidade para MVP substituto de apps descontinuados.
// Função pura: sem rede e sem disco (exceto no modo CLI). Cada critério vai de 0 a 10;
// a nota final é a média ponderada, com justificativa por critério.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const CRITERIOS = Object.freeze({
  dor: { peso: 0.3, rotulo: "Dor do usuário afetado" },
  monetizacao: { peso: 0.3, rotulo: "Potencial de cobrança" },
  brecha: { peso: 0.25, rotulo: "Brecha deixada pelos substitutos" },
  mvp: { peso: 0.15, rotulo: "Viabilidade de MVP (esforço baixo = nota alta)" },
});

const CHAVES = Object.keys(CRITERIOS);

function validarCandidato(c, indice) {
  if (c === null || typeof c !== "object") {
    throw new TypeError(`candidato ${indice}: esperado um objeto`);
  }
  if (typeof c.nome !== "string" || c.nome.trim() === "") {
    throw new TypeError(`candidato ${indice}: 'nome' é obrigatório`);
  }
  for (const chave of CHAVES) {
    const v = c[chave];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 10) {
      throw new TypeError(`'${c.nome}': critério '${chave}' deve ser número entre 0 e 10`);
    }
  }
}

export function pontuar(candidato, indice = 0) {
  validarCandidato(candidato, indice);
  const detalhes = CHAVES.map((chave) => {
    const { peso, rotulo } = CRITERIOS[chave];
    const valor = candidato[chave];
    const just = candidato.justificativas?.[chave];
    return {
      criterio: chave,
      rotulo,
      valor,
      peso,
      contribuicao: valor * peso,
      justificativa: typeof just === "string" ? just : "",
    };
  });
  const bruta = detalhes.reduce((soma, d) => soma + d.contribuicao, 0);
  return { nome: candidato.nome.trim(), nota: Math.round(bruta * 10) / 10, detalhes };
}

export function ranquear(candidatos, { top } = {}) {
  if (!Array.isArray(candidatos) || candidatos.length === 0) {
    throw new TypeError("informe ao menos um candidato");
  }
  if (top !== undefined && (!Number.isInteger(top) || top < 1)) {
    throw new TypeError("'top' deve ser inteiro maior ou igual a 1");
  }
  const pontuados = candidatos.map((c, i) => pontuar(c, i));
  pontuados.sort((a, b) => b.nota - a.nota || a.nome.localeCompare(b.nome, "pt-BR"));
  return top === undefined ? pontuados : pontuados.slice(0, top);
}

// Uso: node v10/ranking-oportunidade.js candidatos.json [top]
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arquivo = process.argv[2];
  if (!arquivo) {
    console.error("uso: node v10/ranking-oportunidade.js candidatos.json [top]");
    process.exit(2);
  }
  const top = process.argv[3] ? Number(process.argv[3]) : undefined;
  const dados = JSON.parse(readFileSync(arquivo, "utf8"));
  console.log(JSON.stringify(ranquear(dados, { top }), null, 2));
}
