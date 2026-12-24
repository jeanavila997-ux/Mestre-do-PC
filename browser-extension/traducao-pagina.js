/**
 * Tradutor de página — injetado na aba (mundo ISOLADO) pelo painel de Ferramentas.
 * Autônomo por exigência do chrome.scripting (files não importa módulos): usa
 * só o DOM e mensagens ao background (type "mestre-chat-lote"). As mesmas
 * regras estão puras e testadas em traducao-core.js.
 */
(() => {
  const PULAR = "script,style,noscript,code,pre,textarea,input,select,button,svg,canvas,iframe,template";
  const PULAR_RE = /^(?:SCRIPT|STYLE|NOSCRIPT|CODE|PRE|TEXTAREA|INPUT|SELECT|OPTION|BUTTON|SVG|CANVAS|IFRAME|TEMPLATE)$/;
  const LIMITE_LOTE = 8000;
  const LIMITE_NO = 3000; // protege o prompt de nós gigantes
  const MAX_NOS = 5000;
  const PROMPT_SYSTEM = "Você é um tradutor. Traduza cada linha numerada; responda exatamente o mesmo número de linhas numeradas, sem comentários.";

  // Nova injeção na aba: encerra o trabalho anterior e volta o texto original.
  if (window.__mestreTradutor) {
    try { window.__mestreTradutor.parar(); window.__mestreTradutor.restaurar(); } catch { /* primeira execução */ }
  }

  let geracao = 0;
  let estado = null; // { idioma, pares: [{ no, original, traduzido }], coletados, lotes, feitos, ativo, cancelado, erro }

  function normalizar(texto) {
    return String(texto || "").replace(/\s+/g, " ").trim();
  }

  /** Nós de texto visíveis, pulando script/style/code/pre/textarea/input e contenteditable. */
  function coletarNos() {
    const raiz = document.body;
    if (!raiz) return [];
    const nos = [];
    const walker = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
      acceptNode(no) {
        if (normalizar(no.nodeValue).length < 2) return NodeFilter.FILTER_REJECT;
        const dono = no.parentElement;
        if (!dono || dono.closest?.(PULAR) || dono.isContentEditable) return NodeFilter.FILTER_REJECT;
        let visivel = true;
        try { visivel = dono.checkVisibility(); } catch { /* navegador sem checkVisibility: assume visível */ }
        if (visivel === false || nos.length >= MAX_NOS) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (walker.nextNode()) nos.push(walker.currentNode);
    return nos;
  }

  function dividir(valores) {
    // margem cobre o cabeçalho do prompt e os prefixos numéricos: mensagens ficam ≤ LIMITE_LOTE
    const teto = LIMITE_LOTE - PROMPT_SYSTEM.length - 120;
    const lotes = [];
    let atual = null;
    let tamanho = 0;
    valores.forEach((v, i) => {
      const custo = v.length + 8;
      if (atual && tamanho + custo > teto) {
        lotes.push(atual);
        atual = null;
      }
      if (!atual) { atual = { inicio: i, valores: [] }; tamanho = 0; }
      atual.valores.push(v);
      tamanho += custo;
    });
    if (atual) lotes.push(atual);
    return lotes;
  }

  function parear(originais, resposta) {
    const mapa = new Map();
    for (const linha of String(resposta || "").split(/\r?\n/)) {
      const m = linha.match(/^\s*(\d{1,4})\s*[.)\-:]\s*(.*)$/);
      if (!m) continue;
      const i = Number(m[1]) - 1;
      const texto = m[2].trim();
      if (i >= 0 && i < originais.length && texto && !mapa.has(i)) mapa.set(i, texto);
    }
    return originais.map((o, i) => mapa.get(i) ?? o);
  }

  function montarMensagens(lote, idioma) {
    const corpo = lote.valores.map((v, i) => `${i + 1}. ${v}`).join("\n");
    return [
      { role: "system", content: PROMPT_SYSTEM },
      { role: "user", content: `Traduza para ${idioma}. Nomes próprios, números e URLs ficam iguais:\n${corpo}` },
    ];
  }

  async function iniciar(idioma) {
    const gen = ++geracao;
    const nos = coletarNos();
    const pares = nos.map((no) => ({ no, original: no.nodeValue, traduzido: "" }));
    const meuEstado = {
      idioma, pares, coletados: pares.length, lotes: 0, feitos: 0,
      ativo: true, cancelado: false, erro: "",
    };
    estado = meuEstado; // rodadas antigas deparam geracao != gen e param sem tocar neste estado
    montarBotao();
    const lotes = dividir(nos.map((no) => normalizar(no.nodeValue).slice(0, LIMITE_NO)));
    meuEstado.lotes = lotes.length;
    atualizarBotao();
    for (const um of lotes) {
      if (geracao !== gen || meuEstado.cancelado) break;
      try {
        const resp = await chrome.runtime.sendMessage({ type: "mestre-chat-lote", mensagens: montarMensagens(um, idioma) });
        if (geracao !== gen || meuEstado.cancelado) break;
        if (!resp || resp.ok !== true) throw new Error(resp?.erro || "O background não respondeu à tradução.");
        const traduzidas = parear(um.valores, resp.texto);
        // aplica por ordem: cada lote guarda onde começam seus nós
        for (let i = 0; i < um.valores.length; i++) {
          const par = pares[um.inicio + i];
          if (!par) continue;
          par.traduzido = traduzidas[i];
          if (par.no) par.no.nodeValue = traduzidas[i];
        }
      } catch (e) {
        meuEstado.erro = String(e?.message || e);
        break;
      }
      meuEstado.feitos++;
      atualizarBotao();
    }
    meuEstado.ativo = false;
    atualizarBotao();
    return resumo(meuEstado);
  }

  function resumo(e) {
    return {
      coletados: e?.coletados || 0,
      lotes: e?.lotes || 0,
      feitos: e?.feitos || 0,
      erro: e?.erro || "",
      cancelado: Boolean(e?.cancelado),
    };
  }

  function parar() {
    if (estado?.ativo) {
      estado.cancelado = true;
      atualizarBotao();
      return true;
    }
    return false;
  }

  /** Devolve nodeValue original em quem já foi traduzido. */
  function restaurar() {
    let restaurados = 0;
    for (const p of estado?.pares || []) {
      if (p.no && p.traduzido) {
        p.no.nodeValue = p.original;
        restaurados++;
      }
    }
    estado = null;
    removerBotao();
    return restaurados;
  }

  function obterEstado() {
    return estado ? {
      ...resumo(estado),
      ativo: Boolean(estado.ativo),
      temTraducao: (estado.pares || []).some((p) => p.traduzido),
    } : null;
  }

  /* ---------- botão flutuante (shadow DOM, longe do CSS do site) ---------- */

  let container = null;
  let sombraBotao = null;

  function montarBotao() {
    if (container) return;
    container = document.createElement("div");
    container.id = "mestre-tradutor-flutuante";
    container.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
    const sombra = container.attachShadow({ mode: "closed" });
    sombraBotao = document.createElement("button");
    sombraBotao.style.cssText = "padding:10px 14px;border:none;border-radius:8px;background:#a200ff;color:#fff;font:13px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.4)";
    sombraBotao.addEventListener("click", () => {
      if (estado?.ativo) parar();
      else restaurar();
    });
    sombra.append(sombraBotao);
    (document.body || document.documentElement).append(container);
    atualizarBotao();
  }

  function atualizarBotao() {
    if (!sombraBotao) return;
    if (estado?.ativo) sombraBotao.textContent = `⏹ Parar tradução (${estado.feitos}/${estado.lotes} lotes)`;
    else if (estado?.erro) sombraBotao.textContent = `⚠️ ${estado.erro.slice(0, 90)} — clique para restaurar`;
    else if (estado?.cancelado) sombraBotao.textContent = `↩ Restaurar original (${estado.feitos}/${estado.lotes} lotes feitos)`;
    else if (estado?.coletados) sombraBotao.textContent = "↩ Restaurar original";
    else sombraBotao.textContent = "↩ Restaurar original";
  }

  function removerBotao() {
    container?.remove();
    container = null;
    sombraBotao = null;
  }

  window.__mestreTradutor = { iniciar, parar, restaurar, obterEstado };
})();
