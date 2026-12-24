/**
 * Lógica pura do tradutor de página (testável com node --test).
 * O script injetado (traducao-pagina.js) é autônomo — executeScript com files
 * não permite import — e repete essas regras de forma compacta no navegador.
 */

export const TRAD_LIMITE_LOTE = 8000;
export const TRAD_PROMPT_SYSTEM =
  "Você é um tradutor. Traduza cada linha numerada; responda exatamente o mesmo número de linhas numeradas, sem comentários.";

const TAGS_IGNORADAS = "SCRIPT|STYLE|NOSCRIPT|CODE|PRE|TEXTAREA|INPUT|SELECT|OPTION|BUTTON|SVG|CANVAS|IFRAME|TEMPLATE";
const TAGS_RE = new RegExp(`^(?:${TAGS_IGNORADAS})$`);

/** true quando o texto de um nó deve entrar na tradução (pula script/style/code/pre/textarea/input…). */
export function deveTraduzirTexto(texto = "", tagName = "") {
  const valor = String(texto || "").replace(/\s+/g, " ").trim();
  if (valor.length < 2) return false;
  return !TAGS_RE.test(String(tagName).toUpperCase());
}

/**
 * Divide as linhas em lotes cujo prompt fica ≤ limite caracteres.
 * Cada lote: { inicio, linhas } — inicio é o índice global da primeira linha,
 * para o script injetado aplicar as traduções por ordem nos nós certos.
 * Uma linha maior que o teto segue sozinha num lote próprio.
 */
export function dividirLotesTraducao(linhas = [], limite = TRAD_LIMITE_LOTE) {
  // margem cobre o cabeçalho do prompt do usuário e os prefixos numéricos: o total das mensagens fica ≤ limite
  const teto = Math.max(200, Number(limite) - TRAD_PROMPT_SYSTEM.length - 120);
  const lotes = [];
  let atual = null;
  let tamanho = 0;
  linhas.forEach((bruto, i) => {
    const linha = String(bruto || "").replace(/\s+/g, " ").trim();
    const custo = linha.length + 8; // "123. " + \n
    if (atual && tamanho + custo > teto) {
      lotes.push(atual);
      atual = null;
    }
    if (!atual) {
      atual = { inicio: i, linhas: [] };
      tamanho = 0;
    }
    atual.linhas.push(linha);
    tamanho += custo;
  });
  if (atual) lotes.push(atual);
  return lotes;
}

/** Prompt do usuário para um lote, com linhas numeradas de 1 comecando no lote. */
export function promptLote(lote = { linhas: [] }, idioma = "pt-br") {
  const corpo = lote.linhas.map((l, i) => `${i + 1}. ${l}`).join("\n");
  return `Traduza para ${idioma}. Nomes próprios, números e URLs ficam iguais:\n${corpo}`;
}

/** Mensagens no formato do CONTRATO 3 (mestre-chat-lote) para um lote. */
export function mensagensLote(lote = { linhas: [] }, idioma = "pt-br") {
  return [
    { role: "system", content: TRAD_PROMPT_SYSTEM },
    { role: "user", content: promptLote(lote, idioma) },
  ];
}

/**
 * Emparelha as linhas numeradas da resposta com os originais.
 * Linha ausente, fora da faixa ou vazia mantém o original. Pura.
 */
export function parearTraducao(originais = [], resposta = "") {
  const mapa = new Map();
  for (const linha of String(resposta || "").split(/\r?\n/)) {
    const m = linha.match(/^\s*(\d{1,4})\s*[.)\-:]\s*(.*)$/);
    if (!m) continue;
    const i = Number(m[1]) - 1;
    const texto = m[2].trim();
    if (i >= 0 && i < originais.length && texto && !mapa.has(i)) mapa.set(i, texto);
  }
  return originais.map((o, i) => mapa.get(i) ?? String(o));
}

/** Progresso: contagem, porcentagem e texto curto para a UI. */
export function contagemProgresso(feitos = 0, total = 0) {
  const f = Math.max(0, Math.floor(Number(feitos) || 0));
  const t = Math.max(0, Math.floor(Number(total) || 0));
  const pct = t ? Math.min(100, Math.round((f / t) * 100)) : 0;
  return { feitos: f, total: t, pct, texto: `${f}/${t} lote(s)` };
}
