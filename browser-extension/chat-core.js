/**
 * Lógica pura do chat da extensão (sem chrome.*): histórico, limites e
 * quebra do texto em blocos seguros para renderizar com textContent.
 */

export const LIMITE_HISTORICO = 24; // mensagens enviadas ao modelo por turno
export const LIMITE_TEXTO = 8000; // caracteres por mensagem
export const LIMITE_SALVO = 200; // mensagens guardadas no navegador

/** Normaliza o texto digitado: CRLF -> LF, sem espaços nas pontas, truncado. */
export function limparTexto(texto) {
  return String(texto ?? "").replace(/\r\n/g, "\n").trim().slice(0, LIMITE_TEXTO);
}

/** Cria uma mensagem validada. Lança erro em papel inválido ou texto vazio. */
export function criarMensagem(papel, texto) {
  if (papel !== "user" && papel !== "assistant") throw new Error("Papel inválido: " + papel);
  const conteudo = limparTexto(texto);
  if (!conteudo) throw new Error("Escreva uma mensagem antes de enviar.");
  return { role: papel, content: conteudo };
}

/** Lê o histórico salvo no storage e descarta qualquer coisa fora do formato. */
export function normalizarHistorico(salvo) {
  if (!Array.isArray(salvo)) return [];
  const out = [];
  for (const m of salvo) {
    const papel = m?.role;
    if (papel !== "user" && papel !== "assistant") continue;
    const conteudo = limparTexto(m?.content);
    if (conteudo) out.push({ role: papel, content: conteudo });
  }
  return out.slice(-LIMITE_SALVO);
}

/** Últimas N mensagens, sempre começando por uma mensagem do usuário. */
export function historicoParaModelo(mensagens, limite = LIMITE_HISTORICO) {
  const janela = normalizarHistorico(mensagens).slice(-Math.max(1, limite));
  const primeiroUsuario = janela.findIndex((m) => m.role === "user");
  return primeiroUsuario <= 0 ? janela : janela.slice(primeiroUsuario);
}

/** Título curto da conversa a partir da primeira pergunta. */
export function tituloDaConversa(mensagens) {
  const primeira = normalizarHistorico(mensagens).find((m) => m.role === "user");
  if (!primeira) return "Conversa nova";
  const titulo = primeira.content.replace(/\s+/g, " ").trim();
  return titulo.length > 42 ? titulo.slice(0, 41) + "…" : titulo;
}

/**
 * Separa texto e blocos ```linguagem ...``` . Nunca gera HTML: o chamador usa
 * textContent, então resposta do modelo não vira markup executável.
 */
export function blocosDeTexto(texto) {
  const cru = String(texto ?? "").replace(/\r\n/g, "\n");
  const blocos = [];
  const re = /```([a-zA-Z0-9+#._-]*)\n?([\s\S]*?)```/g;
  let ultimo = 0;
  let m;
  while ((m = re.exec(cru))) {
    if (m.index > ultimo) blocos.push({ tipo: "texto", conteudo: cru.slice(ultimo, m.index) });
    blocos.push({ tipo: "codigo", linguagem: (m[1] || "").toLowerCase(), conteudo: m[2].replace(/\n$/, "") });
    ultimo = re.lastIndex;
  }
  if (ultimo < cru.length) blocos.push({ tipo: "texto", conteudo: cru.slice(ultimo) });
  return blocos.filter((b) => b.tipo === "codigo" || b.conteudo.trim() !== "");
}

/* ---------- Habilidades personalizadas por página ---------- */

export const LIMITE_HABILIDADES = 6;
export const LIMITE_JSON_PROMPT = 6000;

/**
 * Prompt para a IA sugerir habilidades personalizadas a partir do JSON
 * extraído da página em uso. Pede JSON puro (sem cercas) para poder parsear.
 */
export function montarPromptHabilidades({ titulo = "", url = "", json = "", maxChars = LIMITE_JSON_PROMPT } = {}) {
  const corpo = String(json || "").slice(0, Math.max(200, maxChars));
  return [
    "Você ajuda a criar habilidades personalizadas para o Mestre do PC (extensão do navegador).",
    `Página em uso: ${String(titulo || "sem título").trim()} — ${String(url || "").trim()}`,
    "Resumo em JSON extraído da página (pode estar truncado):",
    corpo,
    "",
    "Sugira de 3 a 6 habilidades personalizadas úteis para ESTA página: rotinas reutilizáveis",
    "que a extensão poderia executar (extrair dados, acompanhar preços, preencher formulários,",
    "organizar links, gerar resumos, vigiar mudanças na página...).",
    "Cada habilidade precisa ser concreta para este site, não genérica.",
    "",
    "Responda SOMENTE com JSON válido, sem comentários e sem cercas de código, no formato:",
    '[{"nome":"nome curto","descricao":"o que faz, em pt-BR","entrada":"o que precisa (URL, termo, campo)","exemplo":"passo a passo resumido"}]',
  ].join("\n");
}

/** Tenta ler JSON da resposta do modelo: direto, com cerca ```json ou recortando o 1º bloco. */
export function extrairJson(texto) {
  const cru = String(texto ?? "").trim();
  if (!cru) return { ok: false, valor: null, erro: "resposta vazia" };
  const tentativas = [cru];
  const cerca = cru.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (cerca) tentativas.push(cerca[1].trim());
  for (const [abre, fecha] of [["[", "]"], ["{", "}"]]) {
    const i = cru.indexOf(abre);
    const j = cru.lastIndexOf(fecha);
    if (i >= 0 && j > i) tentativas.push(cru.slice(i, j + 1));
  }
  for (const t of tentativas) {
    try {
      return { ok: true, valor: JSON.parse(t), erro: "" };
    } catch { /* tenta o próximo formato */ }
  }
  return { ok: false, valor: null, erro: "não foi possível interpretar JSON" };
}

/** Normaliza a sugestão da IA: aceita lista ou {habilidades:[...]}. */
export function validarHabilidades(valor) {
  const bruto = Array.isArray(valor) ? valor : Array.isArray(valor?.habilidades) ? valor.habilidades : [];
  const out = [];
  for (const item of bruto) {
    if (out.length >= LIMITE_HABILIDADES) break;
    if (!item || typeof item !== "object") continue;
    const nome = String(item.nome ?? item.name ?? "").trim().slice(0, 80);
    if (!nome) continue;
    out.push({
      nome,
      descricao: String(item.descricao ?? item.description ?? "").trim().slice(0, 400),
      entrada: String(item.entrada ?? item.input ?? "").trim().slice(0, 200),
      exemplo: String(item.exemplo ?? item.example ?? "").trim().slice(0, 600),
    });
  }
  return out;
}

/* ---------- Acervo de habilidades salvas ---------- */

export const LIMITE_HABILIDADES_SALVAS = 50;

let sequencia = 0;

/** Anota id, origem e horário numa habilidade sugerida (null se inválida). */
export function habilidadeSalvavel(habilidade, { origem = "", agora = new Date().toISOString() } = {}) {
  const [item] = validarHabilidades([habilidade]);
  if (!item) return null;
  sequencia += 1;
  return {
    ...item,
    id: `hab-${Date.now().toString(36)}-${sequencia}`,
    origem: String(origem || "").slice(0, 300),
    criadoEm: String(agora),
  };
}

/** Normaliza o acervo lido do storage (descarta lixo e duplicatas por nome). */
export function normalizarSalvas(salvo) {
  if (!Array.isArray(salvo)) return [];
  const vistos = new Set();
  const out = [];
  for (const h of salvo) {
    const [item] = validarHabilidades([h]);
    if (!item) continue;
    const chave = item.nome.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({
      ...item,
      id: String(h?.id || `legado-${out.length}`),
      origem: String(h?.origem || "").slice(0, 300),
      criadoEm: String(h?.criadoEm || ""),
    });
  }
  return out.slice(-LIMITE_HABILIDADES_SALVAS);
}

/** Junta sugestões novas ao acervo sem sobrescrever nomes já existentes. */
export function mesclarHabilidades(salvas, novas, opcoes = {}) {
  const atuais = normalizarSalvas(salvas);
  const existentes = new Set(atuais.map((h) => h.nome.toLowerCase()));
  const adicionadas = [];
  for (const h of Array.isArray(novas) ? novas : []) {
    const item = habilidadeSalvavel(h, opcoes);
    if (!item || existentes.has(item.nome.toLowerCase())) continue;
    existentes.add(item.nome.toLowerCase());
    adicionadas.push(item);
  }
  const habilidades = [...atuais, ...adicionadas].slice(-LIMITE_HABILIDADES_SALVAS);
  return { habilidades, adicionadas: adicionadas.length, total: habilidades.length };
}

/** Texto de follow-up para usar uma habilidade salva no chat. */
export function perguntaDaHabilidade(habilidade, { pagina = "" } = {}) {
  const h = habilidadeSalvavel(habilidade) || habilidade || {};
  const alvo = pagina ? ` na página ${pagina}` : "";
  return [
    `Quero aplicar a habilidade "${h.nome || "sem nome"}"${alvo}.`,
    h.descricao ? `Objetivo: ${h.descricao}` : "",
    h.entrada ? `Entrada necessária: ${h.entrada}` : "",
    h.exemplo ? `Exemplo de passos: ${h.exemplo}` : "",
    "Transforme isso em passos executáveis com os dados desta página e diga o que eu preciso informar.",
  ].filter(Boolean).join("\n");
}

/* ---------- streaming ---------- */

/** Junta o resto da leitura com o pedaço novo e devolve linhas completas. */
export function separarLinhas(resto, pedaco) {
  const buffer = String(resto || "") + String(pedaco || "");
  const partes = buffer.split("\n");
  const novoResto = partes.pop() ?? "";
  const linhas = partes.map((l) => l.replace(/\r$/, "")).filter((l) => l.trim() !== "");
  return { linhas, resto: novoResto };
}

/**
 * Texto incremental de uma linha de stream.
 * - "ndjson": Ollama via launcher ({"message":{"content":...}})
 * - "sse": /chat/completions (data: {"choices":[{"delta":{"content":...}}]})
 * Linha inválida ou de controle devolve "".
 */
export function deltaDoStream(linha, formato = "ndjson") {
  const l = String(linha || "").trim();
  if (!l) return "";
  if (formato === "sse") {
    if (/^data:\s*\[DONE\]$/i.test(l) || l.startsWith(":")) return "";
    const dado = l.startsWith("data:") ? l.slice(5).trim() : (l.startsWith("{") ? l : "");
    if (!dado) return "";
    try {
      const j = JSON.parse(dado);
      const escolha = j?.choices?.[0];
      return escolha?.delta?.content || escolha?.message?.content || "";
    } catch { return ""; }
  }
  try {
    const j = JSON.parse(l);
    if (j?.error) return "";
    if (typeof j?.message?.content === "string") return j.message.content;
    if (typeof j?.response === "string") return j.response;
    if (typeof j?.delta === "string") return j.delta;
    return "";
  } catch { return ""; }
}

/* ---------- acervo: importar / exportar ---------- */

/** Lê um JSON exportado (array ou {habilidades:[...]}) e valida o conteúdo. */
export function lerArquivoHabilidades(texto) {
  const leitura = extrairJson(texto);
  if (!leitura.ok) return { ok: false, habilidades: [], erro: leitura.erro };
  const habilidades = validarHabilidades(leitura.valor);
  if (!habilidades.length) return { ok: false, habilidades: [], erro: "nenhuma habilidade válida no arquivo" };
  return { ok: true, habilidades, erro: "" };
}

/** Markdown da conversa para guardar/compartilhar. */
export function conversaParaMarkdown(mensagens, { titulo = "Conversa", data = new Date().toISOString() } = {}) {
  const linhas = [`# ${titulo}`, "", `_${data}_`, ""];
  for (const m of normalizarHistorico(mensagens)) {
    linhas.push(m.role === "user" ? "## Você" : "## IA", "", m.content, "");
  }
  return linhas.join("\n").trim() + "\n";
}
