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

/** Chave única do acervo de habilidades no chrome.storage.local (chat e Ferramentas). */
export const CHAVE_HABILIDADES = "chatSkills";

/**
 * Prompt para gerar habilidades a partir do CONTEXTO da página em JSON ou Markdown.
 * Pedem JSON puro (sem cercas) para poder parsear com extrairJson + validarHabilidades.
 */
export function montarPromptContextoHabilidade({ titulo = "", url = "", formato = "markdown", contexto = "", maxChars = LIMITE_JSON_PROMPT } = {}) {
  const corpo = String(contexto || "").slice(0, Math.max(200, maxChars));
  const rotulo = formato === "json" ? "JSON extraído da página" : "conteúdo em Markdown da página";
  const anexo = formato === "json"
    ? "Se o JSON expuser dados úteis, use os nomes reais de campos nas sugestões."
    : "Use trechos reais do Markdown (títulos, links, tabelas) nas sugestões.";
  return [
    "Você ajuda a criar habilidades personalizadas para o Mestre do PC (extensão do navegador).",
    `Página em uso: ${String(titulo || "sem título").trim()} — ${String(url || "").trim()}`,
    `${rotulo} (pode estar truncado):`,
    corpo,
    "",
    "Sugira de 1 a 6 habilidades personalizadas úteis para ESTA página: rotinas reutilizáveis",
    "que a extensão poderia executar ou guiar (extrair dados, acompanhar preços, preencher formulários,",
    "organizar links, gerar resumos, vigiar mudanças na página...).",
    "Cada habilidade precisa ser concreta para este site, não genérica.",
    anexo,
    "",
    "Responda SOMENTE com JSON válido, sem comentários e sem cercas de código, no formato:",
    '[{"nome":"nome curto","descricao":"o que faz, em pt-BR","entrada":"o que precisa (URL, termo, campo)","exemplo":"passo a passo resumido"}]',
  ].join("\n");
}

/* ---------- Modelo de decisão ---------- */

/**
 * Prompt do modelo de decisão (barato e rápido): decide, habilidade por habilidade,
 * se o Mestre pode SALVAR sozinho ou deve PERGUNTAR ao usuário antes de salvar.
 */
export function montarPromptDecisao(sugestoes, { titulo = "", url = "" } = {}) {
  const lista = (Array.isArray(sugestoes) ? sugestoes : []).slice(0, 6).map((h, i) => ({
    indice: i,
    nome: h.nome || "",
    descricao: h.descricao || "",
    exemplo: h.exemplo || "",
  }));
  return [
    "Você é o MODELO DE DECISÃO do Mestre do PC: classifica habilidades sugeridas para uma página.",
    `Página: ${String(titulo || "sem título").trim()} — ${String(url || "").trim()}`,
    "Sugestões:",
    JSON.stringify(lista),
    "",
    "Para CADA sugestão, decida:",
    '- "salvar": habilidade segura e útil (leitura/extração/organização/resumo) — o agente pode salvar sem perguntar;',
    '- "perguntar": usa dados pessoais/sensíveis, envia dados para fora, é destrutiva, automação de login/pagamento, ou está vaga — precisa da permissão do usuário.',
    "confianca: 0 a 1, sua certeza na classificação. motivo: em pt-BR, no máximo 80 caracteres.",
    "",
    "Responda SOMENTE com JSON válido, sem cercas, no formato:",
    '[{"indice":0,"decisao":"salvar","confianca":0.9,"motivo":""}]',
  ].join("\n");
}

/** Normaliza a resposta do modelo de decisão: uma entrada por sugestão (padrão: perguntar). */
export function lerDecisoes(valor, total) {
  const bruto = Array.isArray(valor) ? valor : Array.isArray(valor?.decisoes) ? valor.decisoes : [];
  const porIndice = new Map();
  for (const d of bruto) {
    if (!d || typeof d !== "object") continue;
    const indice = Number(d.indice);
    if (!Number.isInteger(indice) || indice < 0 || indice >= total || porIndice.has(indice)) continue;
    const decisao = String(d.decisao ?? d.decision ?? "").trim().toLowerCase() === "salvar" ? "salvar" : "perguntar";
    let confianca = Number(d.confianca ?? d.confidence);
    if (!Number.isFinite(confianca)) confianca = decisao === "salvar" ? 0.5 : 0.4;
    porIndice.set(indice, {
      indice,
      decisao,
      confianca: Math.min(1, Math.max(0, confianca)),
      motivo: String(d.motivo ?? d.reason ?? "").trim().slice(0, 120) || "sem decisão do modelo",
    });
  }
  const out = [];
  for (let i = 0; i < total; i += 1) out.push(porIndice.get(i) || { indice: i, decisao: "perguntar", confianca: 0.5, motivo: "sem decisão do modelo" });
  return out;
}

/** Salvamento automático só com decisão clara (falha fechada por padrão). */
export function deveSalvarAutomatico(decisao, { limite = 0.7 } = {}) {
  if (!decisao || typeof decisao !== "object") return false;
  return decisao.decisao === "salvar" && Number(decisao.confianca) >= limite;
}

/* ---------- Memória local (IndexedDB, embeddings opcional) ---------- */

export const LIMITE_MEMORIAS = 200;
export const LIMITE_MEMORIA_TEXTO = 500;

/** Normaliza memórias lidas do IndexedDB (descarta lixo, deduplica por texto). */
export function normalizarMemorias(lista) {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set();
  const out = [];
  for (const m of lista) {
    if (!m || typeof m !== "object") continue;
    const texto = String(m.texto ?? m.text ?? "").trim().slice(0, LIMITE_MEMORIA_TEXTO);
    if (!texto) continue;
    const chave = texto.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const vetor = Array.isArray(m.vetor) && m.vetor.every((n) => Number.isFinite(n)) ? m.vetor : null;
    out.push({
      id: String(m.id || `mem-${out.length}`),
      texto,
      origem: String(m.origem || "").slice(0, 300),
      criadoEm: String(m.criadoEm || ""),
      vetor,
      // Campos de sincronização com o desktop (cache local): só entram se existirem.
      ...(m.titulo ? { titulo: String(m.titulo).slice(0, 200) } : {}),
      ...(m.source ? { source: String(m.source).slice(0, 100) } : {}),
      ...(m.externalId ? { externalId: String(m.externalId).slice(0, 120) } : {}),
      ...(m.updatedAt ? { updatedAt: String(m.updatedAt) } : {}),
      ...(Number.isFinite(Number(m.version)) ? { version: Math.max(1, Math.trunc(Number(m.version))) } : {}),
    });
  }
  return out.slice(-LIMITE_MEMORIAS);
}

const PALAVRAS_GATILHO_MEMORIA = /^(lembre|lembra|lembrese|lembrar|prefiro|prefira|preferencia|meu |minha |meus |minhas |sou |uso |uso-o|sempre |nunca |quero |gosto |odeio |trabalho |estudo |estudo-|morando|me chamo)/i;

/** Heurística leve: extrai fatos de uma mensagem do usuário (sem IA). */
export function extrairFatosMemoria(texto, { maximo = 3 } = {}) {
  const fatos = [];
  const partes = String(texto || "").split(/[\n.!?;]+/);
  for (const bruta of partes) {
    const parte = bruta.trim().slice(0, 200);
    if (!parte) continue;
    if (PALAVRAS_GATILHO_MEMORIA.test(parte) && !fatos.some((f) => f.toLowerCase() === parte.toLowerCase())) {
      fatos.push(parte);
      if (fatos.length >= maximo) break;
    }
  }
  return fatos;
}

/** Similaridade de cosseno (0 se vetores incompatíveis ou nulos). */
export function cosineSimilaridade(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
  let produto = 0, normaA = 0, normaB = 0;
  for (let i = 0; i < a.length; i += 1) {
    produto += a[i] * b[i];
    normaA += a[i] * a[i];
    normaB += b[i] * b[i];
  }
  if (!normaA || !normaB) return 0;
  return produto / (Math.sqrt(normaA) * Math.sqrt(normaB));
}

/** Cobertura de palavras do termo no texto (0..1), sem bibliotecas. */
export function pontuarPalavras(termo, texto) {
  const tokeniza = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
  const tokensTermo = new Set(tokeniza(termo));
  if (!tokensTermo.size) return 0;
  const tokensTexto = new Set(tokeniza(texto));
  let acertos = 0;
  for (const t of tokensTermo) if (tokensTexto.has(t)) acertos += 1;
  return acertos / tokensTermo.size;
}

/** Pontuação combinada de uma memória para a consulta: semântica (vetor) + palavras. */
export function pontuarMemoria(memoria, { termo = "", vetor = null } = {}) {
  const palavras = pontuarPalavras(termo, memoria.texto);
  let semantica = 0;
  if (vetor && Array.isArray(memoria.vetor)) semantica = Math.max(0, cosineSimilaridade(vetor, memoria.vetor));
  const total = palavras * 0.4 + semantica * 0.6;
  return { total, semantica, palavras };
}

/** Bloco de contexto para injetar memórias no prompt (vazio se não houver). */
export function montarContextoMemoria(memorias, { maximo = 3 } = {}) {
  const uteis = (Array.isArray(memorias) ? memorias : [])
    .filter((m) => m && m.texto)
    .slice(0, maximo)
    .map((m) => `- ${m.texto.slice(0, LIMITE_MEMORIA_TEXTO)}`);
  return uteis.length
    ? `[Memória do usuário — use como contexto, sem repetir literalmente]\n${uteis.join("\n")}`
    : "";
}

/* ---------- Consolidação: 2 modelos independentes compactam a memória ---------- */

export const LIMITE_RESUMO_MEMORIA = 160;

/** Média de vetores (usada para re-embed de um resumo sem nova chamada). */
export function vetorMedio(vetores) {
  const validos = (Array.isArray(vetores) ? vetores : []).filter((v) => Array.isArray(v) && v.length);
  if (!validos.length) return null;
  const n = validos.length;
  const dim = validos[0].length;
  if (validos.some((v) => v.length !== dim)) return null;
  const soma = new Array(dim).fill(0);
  for (const v of validos) for (let i = 0; i < dim; i += 1) soma[i] += v[i];
  return soma.map((x) => x / n);
}

/** Peso total da memória: quantidade e caracteres (o que os arquivos guardam). */
export function pesoMemorias(memorias) {
  const lista = Array.isArray(memorias) ? memorias : [];
  return {
    quantidade: lista.length,
    caracteres: lista.reduce((s, m) => s + String(m?.texto || "").length, 0),
  };
}

/** Sobreposição Jaccard de palavras (fallback de agrupamento sem vetores). */
export function jaccard(ladoA, ladoB) {
  const tokeniza = (s) => new Set(String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((t) => t.length >= 3));
  const a = tokeniza(ladoA);
  const b = tokeniza(ladoB);
  if (!a.size || !b.size) return 0;
  let intersecao = 0;
  for (const t of a) if (b.has(t)) intersecao += 1;
  const uniao = a.size + b.size - intersecao;
  return uniao ? intersecao / uniao : 0;
}

/**
 * Agrupa memórias parecidas (guloso). Com vetores: cosseno ≥ limiar.
 * Sem vetores: Jaccard de palavras ≥ limiar. Devolve grupos com pelo menos 1 item.
 */
export function agruparPorSimilaridade(memorias, { limiar = 0.72, usarVetores = true } = {}) {
  const grupos = [];
  for (const m of Array.isArray(memorias) ? memorias : []) {
    let grupo = null;
    for (const g of grupos) {
      const representante = g[0];
      let similar = 0;
      if (usarVetores && m.vetor && representante.vetor) similar = cosineSimilaridade(m.vetor, representante.vetor);
      else similar = jaccard(m.texto, representante.texto);
      if (similar >= limiar) { grupo = g; break; }
    }
    if (grupo) grupo.push(m);
    else grupos.push([m]);
  }
  return grupos;
}

/**
 * Prompt do segundo modelo independente (decisão/resumo): compacta um grupo de
 * memórias parecidas em UM fato curto, sem perder informação essencial.
 */
export function montarPromptResumoMemoria(memorias, { maxCaracteres = LIMITE_RESUMO_MEMORIA } = {}) {
  const grupo = (Array.isArray(memorias) ? memorias : []).slice(0, 8);
  const lista = grupo.map((m, i) => `${i + 1}. ${String(m?.texto || "").slice(0, 300)}`).join("\n");
  return [
    "Você é o MODELO DE RESUMO do Mestre do PC (funciona independente do modelo de embeddings).",
    "Estes fatos guardados na memória do usuário são parecidos (achados semanticamente):",
    lista,
    "",
    `Compacte-os em UM único fato curto (até ${maxCaracteres} caracteres), em pt-BR, na 1ª pessoa,`,
    "sem perder nenhuma informação essencial dos fatos listados.",
    `Se NÃO conseguir compactar sem perder informação, responda {"resumo":"","perdeu_informacao":true}.`,
    "",
    "Responda SOMENTE com JSON válido, sem cercas:",
    '{"resumo":"fato compacto","perdeu_informacao":false}',
  ].join("\n");
}

/** Normaliza a resposta do modelo de resumo. */
export function lerResumoMemoria(valor) {
  if (!valor || typeof valor !== "object") return { ok: false, resumo: "", perdeu: true };
  const resumo = String(valor.resumo ?? valor.summary ?? "").trim().slice(0, LIMITE_RESUMO_MEMORIA);
  const perdeu = valor.perdeu_informacao === true || valor.perdeu === true;
  if (!resumo || perdeu) return { ok: false, resumo: "", perdeu: true };
  return { ok: true, resumo, perdeu: false };
}

/** Relatório da consolidação em Markdown (o "arquivo" que responde ao processo). */
export function montarRelatorioConsolidacao({ quando = new Date().toISOString(), grupos = [], antes = { quantidade: 0, caracteres: 0 }, depois = { quantidade: 0, caracteres: 0 }, compactadas = 0, modelos = {} } = {}) {
  const poupanca = antes.caracteres
    ? Math.max(0, Math.round((1 - depois.caracteres / antes.caracteres) * 100))
    : 0;
  const linhasGrupos = grupos.length
    ? grupos.map((g) => `> ${g.resumo || g.descricao || "—"} *(de ${g.de} memória(s) → 1)*`).join("\n")
    : "— (nenhum grupo redundante)";
  return [
    "# 🧬 Consolidação de memória — Mestre do PC",
    "",
    `- **Quando:** ${quando}`,
    `- **Modelo embeddings:** ${modelos.embedding || "palavras (fallback)"}`,
    `- **Modelo resumo/decisão:** ${modelos.resumo || "—"}`,
    "",
    "## Peso da memória (arquivos menor)",
    "",
    `| | antes | depois |`,
    `|---|---|---|`,
    `| memórias | ${antes.quantidade} | ${depois.quantidade} |`,
    `| caracteres | ${antes.caracteres} | ${depois.caracteres} |`,
    "",
    `**Compactação: ${compactadas} memória(s) fundida(s); poupança de ~${poupanca}% no peso.**`,
    "",
    "## Grupos",
    "",
    linhasGrupos,
    "",
    "*Geração automática: embeddings interpretam a memória total; o modelo de resumo decide e compacta.*",
    "",
  ].join("\n");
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

/**
 * Texto incremental de uma linha SSE do Gemini (streamGenerateContent?alt=sse).
 * Aceita "data: {json}" e concatena candidates[0].content.parts[*].text.
 * Devolve null em "data: [DONE]", linha vazia/evento de controle e JSON inválido
 * (o chamador usa null para pular a linha; "" é evento válido sem texto).
 */
export function deltaDoGemini(linha) {
  const l = String(linha || "").trim();
  if (!l.startsWith("data:")) return null;
  const dado = l.slice(5).trim();
  if (!dado || /^\[DONE\]$/i.test(dado)) return null;
  try {
    const j = JSON.parse(dado);
    const partes = j?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(partes)) return "";
    return partes.map((p) => p?.text || "").join("");
  } catch {
    return null;
  }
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
