function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function filterSkills(skills, query, limit = Infinity) {
  const list = Array.isArray(skills) ? skills : [];
  const tokens = normalize(query).trim().split(/\s+/).filter(Boolean);
  const ranked = [];

  for (let index = 0; index < list.length; index++) {
    const skill = list[index];
    const id = normalize(skill.id);
    const title = normalize(skill.title);
    const category = normalize(skill.category);
    const tags = (skill.tags || []).map(normalize);

    let score = 0;
    let matched = true;
    for (const token of tokens) {
      let best = -1;
      if (id === token) best = 0;
      else if (id.startsWith(token)) best = 1;
      else if (title.startsWith(token)) best = 2;
      else if (id.includes(token)) best = 3;
      else if (title.includes(token) || category.includes(token) || tags.some((tag) => tag.includes(token))) best = 4;
      if (best < 0) { matched = false; break; }
      // O token mais "difícil" domina o score (menor = melhor).
      score = Math.max(score, best);
    }
    if (!matched) continue;
    ranked.push({ skill, score, index });
  }

  ranked.sort((a, b) => a.score - b.score || a.index - b.index);
  const max = Number.isFinite(limit) ? Math.max(0, limit) : ranked.length;
  return ranked.slice(0, max).map((entry) => entry.skill);
}

export function applySkillShortcut(text, skills) {
  const value = String(text || "");
  const match = value.match(/^\/([^\s]+)(?:\s+([\s\S]*))?$/);
  if (!match) return { matched: false, text: value };

  const shortcut = normalize(match[1]);
  const skill = (Array.isArray(skills) ? skills : []).find((item) => normalize(item.id) === shortcut);
  if (!skill) return { matched: false, text: value };

  const body = String(skill.body || skill.description || "").trim();
  const request = (match[2] || "").trim();
  const parts = [`Use a skill \"${skill.title || skill.id}\" como contexto de trabalho.`, body];
  if (request) parts.push(`Pedido do usuário: ${request}`);

  return { matched: true, skill, text: parts.filter(Boolean).join("\n\n") };
}

export function buildAttachmentContext(prompt, attachments) {
  const list = Array.isArray(attachments) ? attachments : [];
  const textAttachments = list
    .filter((attachment) => attachment.kind === "text" && attachment.content)
    .map((attachment) => `[${attachment.name}]\n${attachment.content}`);
  const binaryAttachments = list
    .filter((attachment) => attachment.kind === "binary")
    .map((attachment) => `[${attachment.name}] arquivo binário (${attachment.mime || "tipo não informado"}); o conteúdo não foi extraído pelo navegador.`);
  const images = list
    .filter((attachment) => attachment.kind === "image" && attachment.base64)
    .map((attachment) => attachment.base64);
  const sections = [...textAttachments, ...binaryAttachments];

  return {
    text: sections.length
      ? `${prompt}\n\n--- Arquivos anexados ---\n${sections.join("\n\n")}`
      : prompt,
    images,
  };
}
