// Busca no Hacker News injetada pelo Mestre do PC (content script).
// Usa a API pública Algolia do HN (sem chave). Não altera o servidor do HN.
(() => {
  "use strict";
  const MOUNT_ID = "mestre-hn-search";
  if (document.getElementById(MOUNT_ID)) return;

  const center = document.querySelector("center") || document.body;
  if (!center) return;

  const decodeEntities = (value) => {
    const ta = document.createElement("textarea");
    ta.innerHTML = String(value ?? "");
    return ta.value;
  };

  const timeAgo = (unixSeconds) => {
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(unixSeconds || 0));
    if (diff < 3600) return `${Math.max(1, Math.floor(diff / 60))}m atrás`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
    return `${Math.floor(diff / 86400)}d atrás`;
  };

  const box = document.createElement("div");
  box.id = MOUNT_ID;
  box.setAttribute("style", "font-family:Verdana,Geneva,sans-serif;font-size:10pt;margin:10px auto;max-width:760px;text-align:left;");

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
  for (const [value, label] of [["story", "Histórias"], ["comment", "Comentários"]]) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    select.appendChild(opt);
  }

  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Buscar";
  button.setAttribute("style", "padding:5px 12px;font:inherit;background:#ff6600;color:#fff;border:1px solid #cc5200;cursor:pointer;");

  const status = document.createElement("div");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.setAttribute("style", "margin-top:6px;color:#333;");

  const list = document.createElement("ol");
  list.setAttribute("style", "margin:8px 0 0;padding-left:22px;line-height:1.5;");

  form.append(input, select, button);
  box.append(form, status, list);
  center.prepend(box);

  const renderHit = (hit) => {
    const li = document.createElement("li");
    const isComment = select.value === "comment";
    const titleText = decodeEntities(isComment ? (hit.story_title || "") : (hit.title || ""));
    const itemUrl = `https://news.ycombinator.com/item?id=${encodeURIComponent(hit.objectID)}`;
    const a = document.createElement("a");
    a.href = hit.url && !isComment ? hit.url : itemUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = titleText || "(sem título)";
    li.appendChild(a);

    const meta = document.createElement("div");
    meta.setAttribute("style", "color:#828282;font-size:8pt;");
    const parts = [];
    if (!isComment && hit.points != null) parts.push(`${hit.points} pontos`);
    if (hit.author) parts.push(`por ${hit.author}`);
    if (hit.created_at_i) parts.push(timeAgo(hit.created_at_i));
    meta.textContent = parts.join(" | ");
    li.appendChild(meta);

    if (!isComment && hit.num_comments != null) {
      const c = document.createElement("a");
      c.href = itemUrl;
      c.target = "_blank";
      c.rel = "noopener noreferrer";
      c.textContent = `${hit.num_comments} comentários`;
      c.setAttribute("style", "font-size:8pt;color:#828282;");
      li.append(" | ", c);
    }
    return li;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    list.replaceChildren();
    if (!query) {
      status.textContent = "Digite um termo para buscar.";
      input.focus();
      return;
    }
    status.textContent = "Buscando…";
    button.disabled = true;
    try {
      const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=${encodeURIComponent(select.value)}&hitsPerPage=20`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const hits = Array.isArray(data.hits) ? data.hits : [];
      status.textContent = hits.length ? `${hits.length} resultado(s) para “${query}”: ` : `Nenhum resultado para “${query}”.`;
      for (const hit of hits) list.appendChild(renderHit(hit));
    } catch (error) {
      status.textContent = `Falha na busca no Hacker News: ${error.message}`;
    } finally {
      button.disabled = false;
    }
  });
})();
