// Busca no Hacker News injetada pelo Mestre do PC (content script).
// Combina a API pública Algolia do HN (busca textual) com a API oficial
// Firebase do HN (https://github.com/HackerNews/API): itens, usuários e
// listas top/new/best/ask/show/job. Somente leitura; não altera o HN.
(() => {
  "use strict";
  const MOUNT_ID = "mestre-hn-search";
  if (document.getElementById(MOUNT_ID)) return;

  const center = document.querySelector("center") || document.body;
  if (!center) return;

  const HN_API = "https://hacker-news.firebaseio.com/v0";
  const ALGOLIA_API = "https://hn.algolia.com/api/v1/search";
  const HN_ITEM = "https://news.ycombinator.com/item?id=";
  const HN_USER = "https://news.ycombinator.com/user?id=";
  const RESULT_LIMIT = 20;
  const LIST_SCAN_LIMIT = 60;
  const FETCH_CONCURRENCY = 6;
  const COMMENTS_TO_SHOW = 6;

  const LIST_ENDPOINTS = {
    top: "topstories",
    new: "newstories",
    best: "beststories",
    ask: "askstories",
    show: "showstories",
    job: "jobstories",
  };
  const MODES = [
    ["story", "Histórias (busca)"],
    ["comment", "Comentários (busca)"],
    ["top", "Top (oficial)"],
    ["new", "Novas (oficial)"],
    ["best", "Melhores (oficial)"],
    ["ask", "Ask HN (oficial)"],
    ["show", "Show HN (oficial)"],
    ["job", "Vagas (oficial)"],
  ];
  const TYPE_LABELS = {
    story: "História",
    ask: "Ask HN",
    show: "Show HN",
    job: "Vaga",
    poll: "Enquete",
    comment: "Comentário",
  };

  const isListMode = (mode) => Object.prototype.hasOwnProperty.call(LIST_ENDPOINTS, mode);
  const modeLabel = (mode) => (MODES.find(([value]) => value === mode) || [mode, mode])[1];

  /* ---------- cache e requisições ---------- */

  const itemCache = new Map();
  const userCache = new Map();

  const fetchJson = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const getItem = (id) => {
    const key = String(id ?? "");
    if (!key) return Promise.resolve(null);
    if (!itemCache.has(key)) {
      const request = fetchJson(`${HN_API}/item/${encodeURIComponent(key)}.json`).catch(() => null);
      itemCache.set(key, request);
    }
    return itemCache.get(key);
  };

  const getUser = (id) => {
    const key = String(id ?? "");
    if (!key) return Promise.resolve(null);
    if (!userCache.has(key)) {
      const request = fetchJson(`${HN_API}/user/${encodeURIComponent(key)}.json`).catch(() => null);
      userCache.set(key, request);
    }
    return userCache.get(key);
  };

  const mapLimit = async (items, limit, fn) => {
    const out = new Array(items.length);
    let next = 0;
    const worker = async () => {
      while (next < items.length) {
        const current = next;
        next += 1;
        try {
          out[current] = await fn(items[current], current);
        } catch {
          out[current] = null;
        }
      }
    };
    const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
    await Promise.all(workers);
    return out;
  };

  /* ---------- formatação segura (sem innerHTML com dados remotos) ---------- */

  const htmlToText = (value) => {
    const raw = String(value ?? "");
    if (!raw) return "";
    const withBreaks = raw.replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\/\s*p\s*>/gi, "\n\n");
    const doc = new DOMParser().parseFromString(withBreaks, "text/html");
    return String(doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
  };

  const decodeEntities = (value) => htmlToText(value);

  const truncate = (text, max) => {
    const clean = String(text || "").trim();
    if (clean.length <= max) return clean;
    return `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
  };

  const timeAgo = (unixSeconds) => {
    const ts = Number(unixSeconds || 0);
    if (!ts) return "";
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
    if (diff < 60) return "agora";
    if (diff < 3600) return `${Math.floor(diff / 60)}m atrás`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
    if (diff < 2592000) return `${Math.floor(diff / 86400)}d atrás`;
    if (diff < 31536000) return `${Math.floor(diff / 2592000)}m atrás`;
    return `${Math.floor(diff / 31536000)}a atrás`;
  };

  const formatDate = (unixSeconds) => {
    const ts = Number(unixSeconds || 0);
    if (!ts) return "";
    try {
      return new Date(ts * 1000).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " ");
    }
  };

  const formatMonthYear = (unixSeconds) => {
    const ts = Number(unixSeconds || 0);
    if (!ts) return "";
    try {
      return new Date(ts * 1000).toLocaleDateString("pt-BR", { month: "2-digit", year: "numeric" });
    } catch {
      return new Date(ts * 1000).toISOString().slice(0, 7);
    }
  };

  const domainOf = (url) => {
    try {
      return new URL(url).hostname.replace(/^www\./i, "");
    } catch {
      return "";
    }
  };

  const makeLink = (href, text, style = "") => {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = text;
    if (style) a.setAttribute("style", style);
    return a;
  };

  const makeBadge = (text) => {
    const badge = document.createElement("span");
    badge.textContent = text;
    badge.setAttribute("style",
      "display:inline-block;padding:1px 5px;margin-right:5px;border-radius:3px;background:#ff6600;color:#fff;font-size:7.5pt;font-weight:bold;vertical-align:middle;");
    return badge;
  };

  /* ---------- enriquecimento com a API oficial ---------- */

  const userSummary = (user) => {
    if (!user) return "";
    const parts = [];
    if (user.karma != null) parts.push(`${Number(user.karma).toLocaleString("pt-BR")} de karma`);
    if (user.created) parts.push(`conta desde ${formatMonthYear(user.created)}`);
    return parts.join(" · ");
  };

  const buildResult = async ({
    id,
    type,
    title,
    url,
    author,
    score,
    comments,
    time,
    text,
    kids,
    storyTitle,
    storyId,
    dead,
    deleted,
    user,
  }) => {
    const officialUser = author ? await getUser(author) : null;
    const resolvedUser = user || officialUser;
    return {
      id: String(id ?? ""),
      type: type || "story",
      title: decodeEntities(title || ""),
      url: url || "",
      author: author || "",
      score: score != null ? Number(score) : null,
      comments: comments != null ? Number(comments) : null,
      time: time != null ? Number(time) : null,
      text: htmlToText(text || ""),
      kids: Array.isArray(kids) ? kids : [],
      storyTitle: decodeEntities(storyTitle || ""),
      storyId: storyId ? String(storyId) : "",
      dead: !!dead,
      deleted: !!deleted,
      user: resolvedUser || null,
    };
  };

  const resolveType = (itemType, fallbackType, title) => {
    if (fallbackType === "ask" || fallbackType === "show" || fallbackType === "job") return fallbackType;
    if ((!itemType || itemType === "story") && title) {
      if (/^ask hn\b/i.test(title)) return "ask";
      if (/^show hn\b/i.test(title)) return "show";
    }
    return itemType || fallbackType || "story";
  };

  const enrichAlgoliaHit = async (hit, mode) => {
    if (!hit) return null;
    const id = hit.objectID ?? hit.id;
    if (id == null) return null;
    const official = await getItem(id);
    const isComment = (official?.type || (mode === "comment" ? "comment" : "story")) === "comment";
    let parent = null;
    if (isComment) {
      const parentId = official?.parent ?? hit.story_id;
      if (parentId != null) parent = await getItem(parentId);
      // Se o pai for outro comentário, tenta a história raiz (limitado a um salto).
      if (parent && parent.type === "comment" && parent.parent != null) {
        const root = await getItem(parent.parent);
        if (root && root.type !== "comment") parent = root;
      }
    }
    const parentTitle = parent && parent.type !== "comment" ? parent.title : "";
    const storyTitle = hit.story_title || parentTitle || "";
    const storyId = hit.story_id || (parent && parent.type !== "comment" ? parent.id : "") || "";
    const text = official?.text || (isComment ? hit.comment_text : hit.story_text) || "";
    const title = isComment ? "" : (official?.title || hit.title || "");
    const type = isComment
      ? "comment"
      : resolveType(official?.type, hit._tags?.includes("show_hn") ? "show" : hit._tags?.includes("ask_hn") ? "ask" : "story", title);
    return buildResult({
      id,
      type,
      title,
      url: isComment ? "" : (official?.url || hit.url || ""),
      author: official?.by || hit.author || "",
      score: official?.score ?? hit.points,
      comments: official?.descendants ?? hit.num_comments,
      time: official?.time ?? hit.created_at_i,
      text,
      kids: official?.kids,
      storyTitle,
      storyId,
      dead: official?.dead ?? false,
      deleted: official?.deleted ?? false,
    });
  };

  const enrichOfficialItem = async (item, fallbackType) => {
    if (!item || item.id == null) return null;
    const isComment = item.type === "comment";
    let storyTitle = "";
    let storyId = "";
    if (isComment && item.parent != null) {
      const parent = await getItem(item.parent);
      if (parent && parent.type !== "comment") {
        storyTitle = parent.title || "";
        storyId = String(parent.id);
      } else if (parent && parent.parent != null) {
        const root = await getItem(parent.parent);
        if (root && root.type !== "comment") {
          storyTitle = root.title || "";
          storyId = String(root.id);
        }
      }
    }
    return buildResult({
      id: item.id,
      type: resolveType(item.type, fallbackType, item.title || ""),
      title: item.title || "",
      url: item.url || "",
      author: item.by || "",
      score: item.score,
      comments: item.descendants,
      time: item.time,
      text: item.text || "",
      kids: item.kids,
      storyTitle,
      storyId,
      dead: item.dead,
      deleted: item.deleted,
    });
  };

  /* ---------- buscas ---------- */

  const searchAlgolia = async (mode, query, limit) => {
    const url = `${ALGOLIA_API}?query=${encodeURIComponent(query)}&tags=${encodeURIComponent(mode)}&hitsPerPage=${limit}`;
    const data = await fetchJson(url);
    const hits = Array.isArray(data.hits) ? data.hits : [];
    const enriched = await mapLimit(hits, FETCH_CONCURRENCY, (hit) => enrichAlgoliaHit(hit, mode));
    return enriched.filter(Boolean);
  };

  const searchOfficialList = async (mode, query, limit) => {
    const endpoint = LIST_ENDPOINTS[mode];
    const ids = await fetchJson(`${HN_API}/${endpoint}.json`);
    if (!Array.isArray(ids)) return [];
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length) {
      const pool = ids.slice(0, LIST_SCAN_LIMIT);
      const items = await mapLimit(pool, FETCH_CONCURRENCY, (id) => getItem(id));
      const matches = items.filter((item) => {
        if (!item || item.deleted || item.dead) return false;
        const haystack = `${htmlToText(item.title)} ${htmlToText(item.text)}`.toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      }).slice(0, limit);
      const enriched = await mapLimit(matches, FETCH_CONCURRENCY, (item) => enrichOfficialItem(item, mode));
      return enriched.filter(Boolean);
    }
    const pool = ids.slice(0, limit);
    const items = (await mapLimit(pool, FETCH_CONCURRENCY, (id) => getItem(id)))
      .filter((item) => item && !item.deleted && !item.dead);
    const enriched = await mapLimit(items, FETCH_CONCURRENCY, (item) => enrichOfficialItem(item, mode));
    return enriched.filter(Boolean);
  };

  /* ---------- interface ---------- */

  const box = document.createElement("div");
  box.id = MOUNT_ID;
  box.setAttribute("style", "font-family:Verdana,Geneva,sans-serif;font-size:10pt;margin:10px auto;max-width:820px;text-align:left;color:#222;");

  const form = document.createElement("form");
  form.setAttribute("style", "display:flex;gap:6px;flex-wrap:wrap;align-items:center;");
  form.setAttribute("aria-label", "Buscar no Hacker News");

  const input = document.createElement("input");
  input.type = "search";
  input.name = "q";
  input.placeholder = "Buscar no Hacker News…";
  input.setAttribute("aria-label", "Termo de busca no Hacker News");
  input.setAttribute("style", "flex:1 1 220px;min-width:160px;padding:5px 7px;font:inherit;border:1px solid #999;");

  const select = document.createElement("select");
  select.setAttribute("aria-label", "Tipo de resultado");
  select.setAttribute("style", "padding:5px;font:inherit;border:1px solid #999;background:#fff;");
  for (const [value, label] of MODES) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    select.appendChild(opt);
  }

  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Buscar";
  button.setAttribute("style", "padding:5px 12px;font:inherit;background:#ff6600;color:#fff;border:1px solid #cc5200;cursor:pointer;");

  const hint = document.createElement("div");
  hint.setAttribute("style", "margin-top:5px;color:#555;font-size:8pt;");
  hint.textContent = "Busca textual (Algolia) + dados oficiais do HN: pontos, autor/karma, texto, comentários e listas Top/Novas/Melhores/Ask/Show/Vagas.";

  const status = document.createElement("div");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("style", "margin-top:6px;color:#333;");

  const list = document.createElement("ol");
  list.setAttribute("aria-label", "Resultados da busca no Hacker News");
  list.setAttribute("style", "margin:8px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px;");

  form.append(input, select, button);
  box.append(form, hint, status, list);
  center.prepend(box);

  const syncPlaceholder = () => {
    input.placeholder = isListMode(select.value)
      ? "Opcional: filtrar a lista oficial…"
      : "Buscar no Hacker News…";
  };
  select.addEventListener("change", syncPlaceholder);
  syncPlaceholder();

  const appendComments = async (result, slot, toggleButton) => {
    if (slot.dataset.loaded === "1") {
      const hidden = slot.hidden;
      slot.hidden = !hidden;
      toggleButton.textContent = hidden ? "💬 Ocultar comentários" : "💬 Carregar comentários";
      return;
    }
    let kids = result.kids;
    if (!kids.length && result.id) {
      const fresh = await getItem(result.id);
      if (fresh && Array.isArray(fresh.kids)) kids = fresh.kids;
    }
    if (!kids.length) {
      slot.textContent = "Nenhum comentário neste item.";
      slot.dataset.loaded = "1";
      slot.hidden = false;
      toggleButton.disabled = true;
      return;
    }
    toggleButton.disabled = true;
    toggleButton.textContent = "Carregando comentários…";
    const comments = await mapLimit(kids.slice(0, COMMENTS_TO_SHOW), FETCH_CONCURRENCY, async (kid) => {
      const item = await getItem(kid);
      if (!item || item.deleted || item.dead) return null;
      const user = item.by ? await getUser(item.by) : null;
      return { ...item, user };
    });
    const valid = comments.filter(Boolean);
    slot.replaceChildren();
    if (!valid.length) {
      slot.textContent = "Os comentários disponíveis foram removidos ou estão mortos.";
    } else {
      for (const comment of valid) {
        const block = document.createElement("div");
        block.setAttribute("style", "border-left:3px solid #ff6600;padding:4px 8px;margin:4px 0;background:#fafafa;");
        const head = document.createElement("div");
        head.setAttribute("style", "font-size:8pt;color:#555;");
        const who = comment.by
          ? `👤 ${comment.by}${comment.user ? ` (${Number(comment.user.karma || 0).toLocaleString("pt-BR")} karma)` : ""}`
          : "👤 (removido)";
        const when = comment.time ? ` · ${timeAgo(comment.time)} (${formatDate(comment.time)})` : "";
        head.textContent = `${who}${when}`;
        block.appendChild(head);
        const body = document.createElement("div");
        body.setAttribute("style", "white-space:pre-wrap;font-size:8.5pt;margin-top:2px;color:#222;");
        body.textContent = truncate(htmlToText(comment.text), 420);
        block.appendChild(body);
        if (comment.id != null) {
          const link = makeLink(`${HN_ITEM}${encodeURIComponent(comment.id)}`, "abrir comentário no HN", "font-size:8pt;color:#ff6600;");
          block.appendChild(link);
        }
        slot.appendChild(block);
      }
      const rest = kids.length - valid.length;
      if (rest > 0 || (result.comments || 0) > COMMENTS_TO_SHOW) {
        const more = makeLink(`${HN_ITEM}${encodeURIComponent(result.id)}`, `ver todos os ${result.comments ?? kids.length} comentários no HN`, "font-size:8pt;color:#ff6600;");
        slot.appendChild(more);
      }
    }
    slot.dataset.loaded = "1";
    slot.hidden = false;
    toggleButton.disabled = false;
    toggleButton.textContent = "💬 Ocultar comentários";
  };

  const renderResult = (result, index) => {
    const li = document.createElement("li");
    li.setAttribute("style", "border:1px solid #ddd;border-radius:6px;padding:8px 10px;background:#fff;");
    const isComment = result.type === "comment";
    const itemUrl = `${HN_ITEM}${encodeURIComponent(result.id)}`;
    const storyTitle = result.title || result.storyTitle || "(sem título)";

    const top = document.createElement("div");
    top.setAttribute("style", "line-height:1.4;");
    const rank = document.createElement("span");
    rank.textContent = `${index + 1}. `;
    rank.setAttribute("style", "color:#666;font-size:8.5pt;");
    top.appendChild(rank);
    top.appendChild(makeBadge(TYPE_LABELS[result.type] || result.type || "Item"));
    const titleLink = makeLink(
      isComment ? itemUrl : (result.url || itemUrl),
      isComment ? `Comentário em: ${result.storyTitle || "(história)"}` : storyTitle,
      "font-weight:bold;color:#111;text-decoration:none;"
    );
    top.appendChild(titleLink);
    const domain = !isComment ? domainOf(result.url) : "";
    if (domain) {
      const dom = document.createElement("span");
      dom.textContent = ` (${domain})`;
      dom.setAttribute("style", "color:#666;font-size:8pt;");
      top.appendChild(dom);
    }
    li.appendChild(top);

    const meta = document.createElement("div");
    meta.setAttribute("style", "color:#555;font-size:8pt;margin-top:3px;line-height:1.45;");
    const parts = [];
    if (!isComment && result.score != null) parts.push(`▲ ${Number(result.score).toLocaleString("pt-BR")} pontos`);
    if (!isComment && result.comments != null) parts.push(`💬 ${Number(result.comments).toLocaleString("pt-BR")} comentários`);
    if (result.author) {
      const karma = result.user ? ` · ${Number(result.user.karma || 0).toLocaleString("pt-BR")} karma` : "";
      parts.push(`👤 ${result.author}${karma}`);
    }
    const when = result.time ? `${timeAgo(result.time)} (${formatDate(result.time)})` : "";
    if (when) parts.push(`🕒 ${when}`);
    meta.textContent = parts.join(" · ");
    li.appendChild(meta);

    if (result.user) {
      const userInfo = userSummary(result.user);
      const about = truncate(htmlToText(result.user.about), 160);
      if (userInfo || about) {
        const userLine = document.createElement("div");
        userLine.setAttribute("style", "color:#666;font-size:7.5pt;margin-top:2px;");
        userLine.textContent = about ? `${userInfo}${userInfo && about ? " — " : ""}${about}` : userInfo;
        li.appendChild(userLine);
      }
    }

    if (result.dead || result.deleted) {
      const flag = document.createElement("div");
      flag.setAttribute("style", "color:#a00;font-size:8pt;margin-top:2px;");
      flag.textContent = result.deleted ? "Item removido." : "Item marcado como morto (dead).";
      li.appendChild(flag);
    }

    if (result.text) {
      const excerpt = document.createElement("div");
      excerpt.setAttribute("style", "white-space:pre-wrap;font-size:8.5pt;color:#222;margin-top:5px;padding:4px 6px;background:#f6f6ef;border-radius:3px;max-height:7.5em;overflow:auto;");
      excerpt.textContent = truncate(result.text, isComment ? 420 : 360);
      li.appendChild(excerpt);
    }

    const actions = document.createElement("div");
    actions.setAttribute("style", "margin-top:5px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;font-size:8pt;");
    if (result.id) actions.appendChild(makeLink(itemUrl, "🔗 Item no HN", "color:#ff6600;"));
    if (!isComment && result.url) actions.appendChild(makeLink(result.url, "🌐 Abrir link", "color:#ff6600;"));
    if (result.author) actions.appendChild(makeLink(`${HN_USER}${encodeURIComponent(result.author)}`, "👤 Perfil no HN", "color:#ff6600;"));
    li.appendChild(actions);

    const canLoadComments = !isComment && ((result.kids && result.kids.length) || (result.comments || 0) > 0);
    let slot = null;
    if (canLoadComments) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.textContent = "💬 Carregar comentários";
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("style", "margin-top:5px;padding:2px 8px;font:inherit;font-size:8pt;background:#fff;border:1px solid #cc5200;color:#8a3700;border-radius:3px;cursor:pointer;");
      slot = document.createElement("div");
      slot.hidden = true;
      slot.setAttribute("style", "margin-top:4px;");
      toggle.addEventListener("click", async () => {
        const willShow = slot.hidden;
        toggle.setAttribute("aria-expanded", String(willShow));
        try {
          await appendComments(result, slot, toggle);
        } catch (error) {
          slot.textContent = `Falha ao carregar comentários: ${error.message}`;
          slot.hidden = false;
          toggle.disabled = false;
          toggle.textContent = "💬 Carregar comentários";
        }
        toggle.setAttribute("aria-expanded", String(!slot.hidden));
      });
      li.append(actions, toggle, slot);
    } else {
      li.appendChild(actions);
    }
    return li;
  };

  let requestSeq = 0;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    const mode = select.value;
    const listMode = isListMode(mode);
    list.replaceChildren();
    if (!query && !listMode) {
      status.textContent = "Digite um termo para buscar.";
      input.focus();
      return;
    }
    const seq = ++requestSeq;
    status.textContent = listMode
      ? (query ? `Carregando ${modeLabel(mode)} e filtrando por “${query}”…` : `Carregando ${modeLabel(mode)}…`)
      : `Buscando “${query}” em ${modeLabel(mode)}…`;
    button.disabled = true;
    try {
      const results = listMode
        ? await searchOfficialList(mode, query, RESULT_LIMIT)
        : await searchAlgolia(mode, query, RESULT_LIMIT);
      if (seq !== requestSeq) return;
      if (!results.length) {
        status.textContent = query
          ? `Nenhum resultado para “${query}” em ${modeLabel(mode)}.`
          : `Nenhum item disponível em ${modeLabel(mode)}.`;
        return;
      }
      const scope = query ? ` para “${query}”` : "";
      status.textContent = `${results.length} resultado(s)${scope} em ${modeLabel(mode)}:`;
      const frag = document.createDocumentFragment();
      results.forEach((result, index) => frag.appendChild(renderResult(result, index)));
      list.appendChild(frag);
    } catch (error) {
      if (seq !== requestSeq) return;
      status.textContent = `Falha na busca no Hacker News: ${error.message}`;
    } finally {
      if (seq === requestSeq) button.disabled = false;
    }
  });
})();
