/**
 * scope_validate — gate genérico de escopo/RoE para operações sensíveis.
 *
 * Uso: validar um JSON de escopo (em memória ou por caminho) antes de executar
 * ações de rede/segurança. O validador é neutro de domínio: serve Wi-Fi hoje e
 * módulos futuros amanhã.
 *
 * Segurança:
 *  - scopePath só é aceito DENTRO da raiz do projeto (sem ../ traversal);
 *  - apenas .json;
 *  - nunca executa conteúdo do arquivo.
 */
import { readFile } from "node:fs/promises";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, "..", "..");

function isObject(v) {
  return v && typeof v === "object" && !Array.isArray(v);
}

function parseIso(iso) {
  if (typeof iso !== "string") return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t) : null;
}

function normalizeAction(a) {
  return String(a ?? "").trim().toLowerCase();
}

function containsBlockedChars(text) {
  // lista pequena para evitar injeção/troca de parser em campos livres
  return /[\u0000-\u001F\u007F`"'<>;&|]/.test(String(text ?? ""));
}

/** Resolve e valida caminho de escopo (somente JSON dentro do projeto). */
export function resolveScopePath(scopePath) {
  if (typeof scopePath !== "string" || !scopePath.trim()) {
    throw new Error("scopePath ausente ou inválido.");
  }
  const abs = resolve(PROJECT_ROOT, scopePath);
  if (!abs.startsWith(PROJECT_ROOT)) {
    throw new Error("scopePath fora da raiz do projeto (traversal bloqueado).");
  }
  if (extname(abs).toLowerCase() !== ".json") {
    throw new Error("scopePath deve apontar para um .json.");
  }
  return abs;
}

/** Carrega o JSON de escopo por caminho (já validado). */
export async function loadScopeFromPath(scopePath) {
  const abs = resolveScopePath(scopePath);
  const raw = await readFile(abs, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("scopePath não contém JSON válido.");
  }
  if (!isObject(parsed)) throw new Error("escopo deve ser um objeto JSON.");
  return { scope: parsed, absolutePath: abs };
}

/**
 * Valida janela temporal + RoE + ações permitidas.
 *
 * Entradas aceitas:
 *  - { scope: {...} }
 *  - { scopePath: "wifi/scope/meu-escopo.json" }
 */
export async function validateScope(input = {}) {
  const warnings = [];
  const errors = [];
  const now = new Date();

  let scope = null;
  let source = "inline";
  let absolutePath = null;

  if (isObject(input.scope)) {
    scope = input.scope;
  } else if (input.scopePath) {
    source = "file";
    try {
      const loaded = await loadScopeFromPath(String(input.scopePath));
      scope = loaded.scope;
      absolutePath = loaded.absolutePath;
    } catch (e) {
      return {
        ok: false,
        command: "scope.validate",
        valid: false,
        source,
        reason: e?.message || String(e),
        errors: [e?.message || String(e)],
      };
    }
  } else {
    return {
      ok: false,
      command: "scope.validate",
      valid: false,
      source,
      reason: "informe scope (objeto) ou scopePath (.json)",
      errors: ["scope ausente"],
    };
  }

  // Nome/id opcionais, mas quando presentes devem ser seguros.
  const scopeId = scope.id ?? scope.name ?? null;
  if (scopeId != null) {
    if (typeof scopeId !== "string" || scopeId.length > 120 || containsBlockedChars(scopeId)) {
      errors.push("id/name do escopo inválido (caracteres bloqueados ou tamanho > 120)");
    }
  }

  // Janela temporal: aceita tanto validFrom/validUntil quanto window.startUtc/endUtc.
  const fromIso = scope.validFrom ?? scope.window?.startUtc ?? null;
  const untilIso = scope.validUntil ?? scope.window?.endUtc ?? null;
  const from = fromIso ? parseIso(fromIso) : null;
  const until = untilIso ? parseIso(untilIso) : null;

  if (fromIso && !from) errors.push("validFrom/window.startUtc inválido (ISO-8601)");
  if (untilIso && !until) errors.push("validUntil/window.endUtc inválido (ISO-8601)");
  if (from && until && from > until) errors.push("janela temporal inválida: início após fim");
  if (from && now < from) errors.push("escopo ainda não está ativo (fora da janela)");
  if (until && now > until) errors.push("escopo expirado (fora da janela)");

  // RoE (rules of engagement): gate explícito.
  const roe = isObject(scope.roe) ? scope.roe : null;
  if (!roe) {
    errors.push("roe ausente");
  } else {
    const aprovado = roe.approved === true || roe.accepted === true || roe.authorized === true;
    if (!aprovado) errors.push("roe não aprovado (expected: approved/accepted/authorized=true)");
    if (roe.ticket != null && (typeof roe.ticket !== "string" || roe.ticket.length > 120 || containsBlockedChars(roe.ticket))) {
      errors.push("roe.ticket inválido");
    }
  }

  // Ações permitidas: opcional, mas fortemente recomendado para gates finos.
  const allowedActions = Array.isArray(scope.allowedActions)
    ? [...new Set(scope.allowedActions.map(normalizeAction).filter(Boolean))]
    : [];
  if (allowedActions.length === 0) warnings.push("allowedActions ausente — gate sem granularidade de ação");

  // Alvos/targets: opcional, mas recomendado (se existir, valida formato básico).
  if (scope.targets != null) {
    if (!Array.isArray(scope.targets) || scope.targets.length === 0) {
      errors.push("targets inválido: quando presente deve ser array não-vazio");
    } else {
      for (const [i, t] of scope.targets.entries()) {
        if (!isObject(t)) { errors.push(`targets[${i}] inválido: esperado objeto`); continue; }
        if (t.bssid && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(String(t.bssid))) {
          errors.push(`targets[${i}].bssid inválido`);
        }
        if (t.ssid && (typeof t.ssid !== "string" || t.ssid.length < 1 || t.ssid.length > 32 || containsBlockedChars(t.ssid))) {
          errors.push(`targets[${i}].ssid inválido`);
        }
      }
    }
  }

  // Se pedirem validação de ação específica, ela precisa estar no allowlist.
  if (input.requestedAction != null) {
    const requested = normalizeAction(input.requestedAction);
    if (!requested) errors.push("requestedAction inválida");
    else if (allowedActions.length > 0 && !allowedActions.includes(requested)) {
      errors.push(`ação '${requested}' não permitida pelo escopo`);
    }
  }

  const valid = errors.length === 0;
  return {
    ok: valid,
    command: "scope.validate",
    valid,
    source,
    scopeId: scopeId || null,
    ...(absolutePath ? { absolutePath } : {}),
    nowUtc: now.toISOString(),
    window: {
      fromUtc: from?.toISOString() ?? null,
      untilUtc: until?.toISOString() ?? null,
      activeNow: Boolean(from || until) ? (from ? now >= from : true) && (until ? now <= until : true) : null,
    },
    roe: {
      present: !!roe,
      approved: !!(roe && (roe.approved === true || roe.accepted === true || roe.authorized === true)),
      ticket: typeof roe?.ticket === "string" ? roe.ticket : null,
    },
    allowedActions,
    errors,
    ...(warnings.length ? { warnings } : {}),
  };
}

/* -------------------------------------------------------------------------- */
/* Gate efectivo para operações destrutivas                                   */
/* -------------------------------------------------------------------------- */

/**
 * Aplica o escopo como GATE antes de uma operação destrutiva.
 *
 * Política:
 *  - escopo presente nos args (scopePath/scope) → sempre validado; se falhar,
 *    a operação é bloqueada (fail-closed), independente da env;
 *  - sem escopo → bloqueado APENAS quando MESTRE_SCOPE_GATE=1 (opt-in), para
 *    não quebrar o uso atual de quem nunca configurou escopo;
 *  - `enforce` permite injetar a política em testes sem mexer no ambiente.
 *
 * @returns {{ required:boolean, allowed:boolean, report:object|null, reason:string|null }}
 */
export async function enforceScopeGate({ args = {}, action, enforce = null } = {}) {
  const ativo = enforce !== null
    ? Boolean(enforce)
    : String(process.env.MESTRE_SCOPE_GATE ?? "0") === "1";

  // ATENÇÃO: em browser_sw_unregister, `args.scope` é a URL do service worker,
  // não o escopo do gate. Só tratamos como escopo quando for OBJETO. O escopo
  // inline para esse caso vem em `scopePolicy`.
  const a = args || {};
  const escopoInline = a.scopePolicy && typeof a.scopePolicy === "object" && !Array.isArray(a.scopePolicy)
    ? a.scopePolicy
    : (a.scope && typeof a.scope === "object" && !Array.isArray(a.scope) ? a.scope : null);
  const temEscopo = Boolean(a.scopePath || escopoInline);

  if (!temEscopo) {
    if (!ativo) return { required: false, allowed: true, report: null, reason: null };
    return {
      required: true,
      allowed: false,
      report: null,
      reason: `operação '${action}' é destrutiva e exige escopo: informe scopePath (ou defina MESTRE_SCOPE_GATE=0 para dispensar)`,
    };
  }

  const report = await validateScope({
    scopePath: a.scopePath,
    scope: escopoInline,
    requestedAction: action,
  });

  return {
    required: true,
    allowed: report.ok === true,
    report,
    reason: report.ok ? null : (report.errors?.join("; ") || report.reason || "escopo inválido"),
  };
}

/** Remove as chaves de escopo dos args antes de repassar ao handler/comando. */
export function stripScopeArgs(args = {}) {
  const { scopePath, scopePolicy, scope, ...resto } = args || {};
  // `scope` só é removido quando é objeto (política). Quando é string, é
  // parâmetro real da operação (ex.: URL do service worker em unregister).
  if (scope && typeof scope === "object" && !Array.isArray(scope)) return resto;
  return scope === undefined ? resto : { ...resto, scope };
}
