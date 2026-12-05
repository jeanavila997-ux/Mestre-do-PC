/**
 * Parser puro-JS do dump chrome://serviceworker-internals / edge://serviceworker-internals.
 *
 * O dump é texto de log do Chromium (não precisa de PowerShell nem de privilégio):
 * o usuário copia a página (Ctrl+A, Ctrl+C) e cola no argumento `dump`. Este módulo
 * extrai workers e registros num formato estruturado, sem executar nada e sem
 * tocar no navegador (browser.sw.inspect via CDP fica para depois — clients[] e
 * rules[] não existem no texto do dump e não são inventados aqui).
 *
 * Segurança: entrada é texto arbitrário — nada é ecoado além de campos extraídos
 * de chaves conhecidas e URLs de escopo/script (necessários para o relatório);
 * o tamanho da entrada é limitado.
 */

const MAX_DUMP_CHARS = 2_000_000;

const EXTENSION_SCHEME = /(?:chrome|edge|chromium|brave)-extension:/i;

/** Chaves aceitas em cada tipo de bloco (normalizadas, minúsculas, sem "SW "). */
const CHAVES_REGISTRO = new Set(["scope", "storage key", "registration id", "status"]);
const CHAVES_WORKER = new Set([
  "sw id", "version id", "id",
  "script url", "sw script url", "script",
  "scope url", "sw scope url",
  "registration id",
  "state", "sw state",
  "fetch handler existence",
]);

function normalizaChave(chave) {
  return String(chave).trim().toLowerCase().replace(/^sw\s+/, "");
}

function normalizaUrl(valor) {
  const url = String(valor ?? "").trim();
  return url || null;
}

function classificarKind(url) {
  if (!url) return null;
  return EXTENSION_SCHEME.test(url) ? "extension" : "page";
}

function mapearFetchHandler(valor) {
  const bruto = String(valor ?? "").trim();
  if (!bruto) return { fetchHandler: null, exists: null, functional: null };
  // Valores do enum FetchHandlerExistence do Chromium: EXISTS,
  // EXISTS_UNFUNCTIONAL (handler existe mas não responde nada útil),
  // DOES_NOT_EXIST, SKIPPED (presença não determinada). Devolve o bruto
  // + derivações; valores desconhecidos ficam com exists/functional null.
  const exists = bruto === "EXISTS" || bruto === "EXISTS_UNFUNCTIONAL" ? true
    : bruto === "DOES_NOT_EXIST" ? false
    : null;
  return {
    fetchHandler: bruto,
    fetchHandlerExists: exists,
    fetchHandlerFunctional: bruto === "EXISTS",
  };
}

function novoWorker() {
  return {
    id: null,
    registrationId: null,
    scope: null,
    script: null,
    kind: null,
    state: null,
    running: false,
    fetchHandler: null,
    fetchHandlerExists: null,
    fetchHandlerFunctional: null,
  };
}

function novoRegistro() {
  return { registrationId: null, scope: null, storageKey: null, status: null };
}

/**
 * Faz o parse do texto do dump. Tolerante: formato muda entre versões do
 * Chromium (chaves com/sem prefixo "SW", blocos de registro e de versão),
 * então usa âncoras e um scanner genérico de `chave: valor` em vez de regex
 * de página inteira. Nunca lança por texto inválido — devolve contadores zerados.
 *
 * @param {string} dump - texto completo copiado de chrome://serviceworker-internals
 * @returns {{ ok: boolean, error?: string, counts: {workers: number, registrations: number, extensions: number, running: number}, workers: Array, registrations: Array }}
 */
export function parseSwInternalsDump(dump) {
  if (typeof dump !== "string") {
    return { ok: false, error: "dump deve ser string (texto do serviceworker-internals)", counts: { workers: 0, registrations: 0, extensions: 0, running: 0 }, workers: [], registrations: [] };
  }
  if (dump.length > MAX_DUMP_CHARS) {
    return { ok: false, error: `dump excede ${MAX_DUMP_CHARS} caracteres`, counts: { workers: 0, registrations: 0, extensions: 0, running: 0 }, workers: [], registrations: [] };
  }

  const workers = [];
  const registrations = [];
  let workerAtual = null;
  let registroAtual = null;

  const fechaWorker = () => {
    if (!workerAtual) return;
    if (workerAtual.id || workerAtual.script || workerAtual.scope || workerAtual.state) {
      const origem = workerAtual.script || workerAtual.scope;
      workerAtual.kind = classificarKind(origem);
      workerAtual.running = String(workerAtual.state || "").toUpperCase() === "RUNNING";
      workers.push(workerAtual);
    }
    workerAtual = null;
  };

  const fechaRegistro = () => {
    if (!registroAtual) return;
    if (registroAtual.registrationId || registroAtual.scope || registroAtual.status) {
      registrations.push(registroAtual);
    }
    registroAtual = null;
  };

  for (const linhaBruta of dump.split(/\r?\n/)) {
    const linha = linhaBruta.trim();
    if (!linha) continue;

    // Âncoras: cada "SW State:" abre um worker; "Scope:"/"Registration ID:"
    // abre um registro. Âncora nova fecha o bloco anterior do MESMO tipo e
    // ignora o do outro tipo (o dump alterna seções).
    const ancoraWorker = /^(?:sw\s+)?state:\s*(.+)$/i.exec(linha);
    const ancoraRegistro = /^(?:scope:\s*(.+)|registration id:\s*(.+)|storage key:\s*(.+))$/i.exec(linha);

    if (ancoraWorker) {
      fechaWorker();
      fechaRegistro();
      workerAtual = novoWorker();
      workerAtual.state = ancoraWorker[1].trim();
      continue;
    }
    if (ancoraRegistro) {
      if (/^scope:/i.test(linha) || !registroAtual) {
        fechaRegistro();
        registroAtual = novoRegistro();
      }
      if (ancoraRegistro[1] && /^scope:/i.test(linha)) registroAtual.scope = normalizaUrl(ancoraRegistro[1]);
      else if (ancoraRegistro[2]) registroAtual.registrationId = ancoraRegistro[2].trim();
      else if (ancoraRegistro[3]) registroAtual.storageKey = normalizaUrl(ancoraRegistro[3]);
      continue;
    }

    // Scanner genérico "Chave: valor" dentro do bloco atual.
    const par = /^([A-Za-z][A-Za-z _-]{0,60}):\s*(.*)$/.exec(linha);
    if (!par) continue;
    const chave = normalizaChave(par[1]);
    const valor = par[2].trim();

    if (workerAtual && CHAVES_WORKER.has(chave)) {
      switch (chave) {
        case "sw id": case "version id": case "id":
          workerAtual.id = valor; break;
        case "script url": case "sw script url": case "script":
          workerAtual.script = normalizaUrl(valor); break;
        case "scope url": case "sw scope url":
          workerAtual.scope = normalizaUrl(valor); break;
        case "registration id":
          workerAtual.registrationId = valor; break;
        case "fetch handler existence": {
          Object.assign(workerAtual, mapearFetchHandler(valor));
          break;
        }
        // "state" caiu aqui sem âncora (formato antigo "State: X"): se ainda
        // não há worker em construção, abre um agora.
        default: {
          if (!workerAtual.state) workerAtual.state = valor;
          break;
        }
      }
      continue;
    }

    if (registroAtual && CHAVES_REGISTRO.has(chave)) {
      switch (chave) {
        case "registration id":
          registroAtual.registrationId = valor; break;
        case "storage key":
          registroAtual.storageKey = normalizaUrl(valor); break;
        case "status":
          registroAtual.status = valor; break;
        default:
          break; // scope já foi tratado pela âncora
      }
      continue;
    }
  }

  fechaWorker();
  fechaRegistro();

  const counts = {
    workers: workers.length,
    registrations: registrations.length,
    extensions: workers.filter((w) => w.kind === "extension").length,
    running: workers.filter((w) => w.running).length,
  };
  return { ok: true, counts, workers, registrations };
}
