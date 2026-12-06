/**
 * Capacities do "browser-agent.local" — carrega o manifesto e aplica a política:
 * riskLevel medium|high => aprovação humana via receibo Ed25519.
 *
 * IMPORTANTE: canonicalArgs() é gêmea da versão em v10/security/approvals.js —
 * os dois lados precisam gerar o MESMO hash canônico dos argumentos.
 */

import manifest from "./capabilities.json" with { type: "json" };

export const PROVIDER_ID = manifest.providerId;
export const VERSAO_MANIFESTO = manifest.version;

/* ---------- carrega e valida o manifesto uma vez ---------- */

const CAPACIDADES = (() => {
  const todas = [];
  for (const grupo of manifest.capabilities) {
    for (const tool of grupo.tools) {
      if (!tool.id) throw new Error("Capability sem id no manifesto.");
      if (!["low", "medium", "high"].includes(tool.riskLevel)) {
        throw new Error(`riskLevel inválido em ${tool.id}: ${tool.riskLevel}`);
      }
      const exigida = tool.riskLevel !== "low";
      if (tool.requiredApproval !== exigida) {
        tool.requiredApproval = exigida; // política canônica: medium/high sempre pedem aprovação
      }
      todas.push({ ...tool, categoria: grupo.category });
    }
  }
  const ids = new Set(todas.map((c) => c.id));
  if (ids.size !== todas.length) throw new Error("Ids de capability duplicados no manifesto.");
  return todas;
})();

export function capacidades() {
  return CAPACIDADES.map((c) => ({ ...c, properties: undefined, inputSchema: undefined }));
}

/** Busca por id; null se não existir. */
export function buscarCapability(id) {
  return CAPACIDADES.find((c) => c.id === String(id || "").trim()) || null;
}

/** Política: medium/high exigem receibo assinado (Ed25519). */
export function exigeAprovacao(capability) {
  return Boolean(capability?.riskLevel && capability.riskLevel !== "low");
}

/** Hash canônico dos argumentos (idêntico ao lado do launcher). */
export function canonicalArgs(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return "{}";
  const keys = Object.keys(args).filter((key) => args[key] !== undefined).sort();
  const sorted = {};
  for (const key of keys) {
    const value = args[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      sorted[key] = JSON.parse(canonicalArgs(value));
    } else {
      sorted[key] = value;
    }
  }
  return JSON.stringify(sorted);
}

export async function hashDeArgs(args, { cryptoImpl = globalThis.crypto } = {}) {
  const bytes = new TextEncoder().encode(canonicalArgs(args));
  const digest = await cryptoImpl.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Validação básica: required + enum do inputSchema (o resto é confiado ao handler). */
export function validaEntrada(capability, args = {}) {
  const erros = [];
  const schema = capability?.inputSchema || {};
  if (schema.type !== "object") return erros;
  const props = schema.properties || {};
  for (const nome of Array.isArray(schema.required) ? schema.required : []) {
    const v = args[nome];
    if (v === undefined || v === null || v === "") erros.push(`campo obrigatório ausente: ${nome}`);
  }
  for (const [nome, spec] of Object.entries(props)) {
    const v = args[nome];
    if (v === undefined) continue;
    if (Array.isArray(spec.enum) && !spec.enum.includes(v)) {
      erros.push(`${nome} deve ser um de: ${spec.enum.join(", ")}`);
    }
    if (spec.type === "integer" && (!Number.isInteger(v) || v < (spec.minimum ?? -Infinity) || v > (spec.maximum ?? Infinity))) {
      erros.push(`${nome} deve ser inteiro entre ${spec.minimum ?? "-∞"} e ${spec.maximum ?? "∞"}`);
    }
  }
  return erros;
}
