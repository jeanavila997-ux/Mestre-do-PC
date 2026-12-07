/**
 * Seletor determinístico de perfil/agente.
 * Mantém a decisão auditável e permite preferência explícita do usuário.
 */
const RULES = [
  { id: "coding", terms: ["código", "code", "bug", "refator", "powershell", "node.js", "javascript", "typescript", "rust", "sql", "electron"] },
  { id: "reasoning", terms: ["arquitetura", "diagnóstico", "investigue", "causa raiz", "comparar", "decisão", "planejar"] },
  { id: "agent", terms: ["execute", "automatize", "ferramenta", "comando", "workflow", "arquivo", "processo"] },
  { id: "transcription", terms: ["transcreva", "áudio", "audio", "voz", "whisper"] },
  { id: "dialogue", terms: ["explique", "ensine", "converse", "ideia", "curiosidade"] },
  { id: "fast", terms: ["rápido", "curto", "resuma", "status"] },
  { id: "balanced", terms: [] },
];

export function chooseAgent(query, {
  hasTools = false,
  hasAttachments = false,
  preferredProfile = "",
} = {}) {
  const text = String(query || "").toLowerCase();
  const ranked = RULES.map((rule) => ({
    ...rule,
    score: rule.terms.reduce((score, term) => score + (text.includes(term) ? 1 : 0), 0),
  }));

  if (hasTools) ranked.find((rule) => rule.id === "agent").score += 2;
  if (hasAttachments) ranked.find((rule) => rule.id === "reasoning").score += 1;
  if (preferredProfile) {
    const preferred = ranked.find((rule) => rule.id === preferredProfile);
    if (preferred) preferred.score += 1;
  }

  ranked.sort((a, b) => b.score - a.score);
  const best = ranked[0].score ? ranked[0] : ranked.find((rule) => rule.id === "balanced");

  return {
    profile: best.id,
    confidence: Math.min(0.95, 0.5 + best.score * 0.1),
    reasons: best.terms.filter((term) => text.includes(term)),
    ranking: ranked.map(({ id, score }) => ({ id, score })),
  };
}
