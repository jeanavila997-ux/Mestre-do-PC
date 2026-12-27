// Integração OpenCode x Mestre do PC — estado e sincronização sem segredos.
// Compartilhado pela rota HTTP /opencode/status e pela CLI (mestre-cli.js opencode).
import { existsSync, readFileSync, readdirSync, mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PROJECT_DIR = resolve(__dirname, "..");
export const MCP_SERVER_NAME = "mestre-do-pc";
export const DEFAULT_BASE_URL = "http://127.0.0.1:7777";

/** Diretório de configuração global do OpenCode (permite override em testes). */
export function openCodeConfigPaths(env = process.env) {
  const home = env.USERPROFILE || env.HOME || homedir();
  const dir = env.MESTRE_OPENCODE_CONFIG_DIR || join(home, ".config", "opencode");
  return { dir, file: join(dir, "opencode.json") };
}

/** Remove comentários // e /* *\/ de JSONC sem tocar em strings. */
export function parseJsonc(text) {
  const src = String(text || "");
  if (!src.trim()) return {};
  let out = "";
  let inString = false;
  let quote = "";
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (inString) {
      out += ch;
      if (ch === "\\") {
        if (next !== undefined) { out += next; i += 2; continue; }
      } else if (ch === quote) {
        inString = false;
      }
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") { inString = true; quote = ch; out += ch; i += 1; continue; }
    if (ch === "/" && next === "/") {
      while (i < src.length && src[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  const cleaned = out.replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(cleaned);
}

function readJsonFile(file) {
  try {
    if (!existsSync(file)) return { exists: false, data: null, error: "" };
    const data = parseJsonc(readFileSync(file, "utf8"));
    return { exists: true, data, error: "" };
  } catch (error) {
    return { exists: true, data: null, error: error.message };
  }
}

/** Lista nomes de pastas que contêm SKILL.md abaixo de root (até 6 níveis). */
export function listSkillDirs(root, depth = 0, limit = 6) {
  if (!root || depth > limit) return [];
  let entries;
  try { entries = readdirSync(root, { withFileTypes: true }); } catch { return []; }
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = join(root, entry.name);
    if (existsSync(join(full, "SKILL.md"))) {
      found.push(entry.name);
      continue; // uma pasta com SKILL.md é uma skill; não busca mais fundo nela
    }
    found.push(...listSkillDirs(full, depth + 1, limit));
  }
  return found;
}

function listMarkdownNames(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".md"))
      .map((entry) => entry.name.replace(/\.md$/i, ""))
      .sort();
  } catch { return []; }
}

function mcpEntryFromConfig(config) {
  const servers = config?.mcp?.servers;
  if (servers && typeof servers === "object" && servers[MCP_SERVER_NAME]) return servers[MCP_SERVER_NAME];
  // Compatibilidade com o formato V1 (mcp.<nome>)
  if (config?.mcp && typeof config.mcp === "object" && config.mcp[MCP_SERVER_NAME]) return config.mcp[MCP_SERVER_NAME];
  return null;
}

/** Estado completo da integração OpenCode (somente leitura, sem segredos). */
export function getOpenCodeStatus({ projectDir = PROJECT_DIR, env = process.env } = {}) {
  const configPaths = openCodeConfigPaths(env);
  const globalConfig = readJsonFile(configPaths.file);
  const mcp = mcpEntryFromConfig(globalConfig.data);
  const projectConfigFile = join(projectDir, ".opencode", "opencode.json");
  const projectConfig = readJsonFile(projectConfigFile);
  const skillsDirGlobal = join(configPaths.dir, "skills");
  const skillsGlobaisDir = join(projectDir, "skills-globais");
  const projectSkillsDir = join(projectDir, ".opencode", "skills");
  const commandsDir = join(projectDir, ".opencode", "commands");
  const agentsDir = join(projectDir, ".opencode", "agents");
  const instructionsFile = join(projectDir, "docs", "OPENCODE.md");

  const projectSkills = listSkillDirs(projectSkillsDir);
  const globalSkills = listSkillDirs(skillsDirGlobal);
  const skillsGlobais = listSkillDirs(skillsGlobaisDir);

  const result = {
    ok: true,
    projectDir,
    mcp: {
      name: MCP_SERVER_NAME,
      configured: Boolean(mcp),
      transport: mcp?.type || null,
      configFile: configPaths.file,
    },
    globalConfig: {
      dir: configPaths.dir,
      file: configPaths.file,
      exists: globalConfig.exists,
      validJson: globalConfig.exists ? !globalConfig.error : null,
      error: globalConfig.error || undefined,
    },
    projectConfig: {
      file: projectConfigFile,
      exists: projectConfig.exists,
      validJson: projectConfig.exists ? !projectConfig.error : null,
      instructions: Array.isArray(projectConfig.data?.instructions) ? projectConfig.data.instructions : [],
      skillSources: Array.isArray(projectConfig.data?.skills) ? projectConfig.data.skills : [],
    },
    files: {
      instructionsDoc: existsSync(instructionsFile),
      agents: listMarkdownNames(agentsDir),
      commands: listMarkdownNames(commandsDir),
      projectSkills,
    },
    skills: {
      project: projectSkills.length,
      globaisSource: skillsGlobais.length,
      globalSynced: globalSkills.length,
    },
    endpoints: {
      launcher: env.MESTRE_BASE_URL || DEFAULT_BASE_URL,
      status: "/opencode/status",
      mcpHttp: "/mcp",
    },
  };
  return result;
}

function writeJsonFile(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

/**
 * Sincroniza a integração local: registra o MCP no opencode.json global
 * (com backup) e copia as skills de skills-globais para ~/.config/opencode/skills.
 */
export function syncOpenCodeIntegration({
  projectDir = PROJECT_DIR,
  env = process.env,
  nodePath = process.env.MESTRE_NODE_PATH || process.execPath,
  baseUrl = env.MESTRE_BASE_URL || DEFAULT_BASE_URL,
} = {}) {
  const configPaths = openCodeConfigPaths(env);
  const mcpEntry = join(projectDir, "mcp-server", "index.js");
  if (!existsSync(mcpEntry)) throw new Error(`mcp-server/index.js não encontrado em ${projectDir}`);
  if (!existsSync(join(projectDir, "v10", "launcher.js"))) throw new Error(`v10/launcher.js não encontrado em ${projectDir}`);

  const existing = readJsonFile(configPaths.file);
  if (existing.exists && existing.error) throw new Error(`opencode.json inválido: ${existing.error}`);
  const config = existing.data && typeof existing.data === "object" ? existing.data : {};

  let backup = null;
  if (existing.exists) {
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").replace(/\..*$/, "");
    backup = `${configPaths.file}.bak-mcp-installer-${stamp}`;
    writeFileSync(backup, readFileSync(configPaths.file));
  }

  if (!config.mcp || typeof config.mcp !== "object") config.mcp = {};
  if (!config.mcp.servers || typeof config.mcp.servers !== "object") config.mcp.servers = {};
  config.mcp.servers[MCP_SERVER_NAME] = {
    type: "local",
    command: [nodePath, mcpEntry],
    cwd: projectDir,
    environment: {
      MESTRE_PROJETO_PATH: projectDir,
      MESTRE_BASE_URL: baseUrl,
    },
  };
  writeJsonFile(configPaths.file, config);

  const sourceRoot = join(projectDir, "skills-globais");
  const skillsDir = join(configPaths.dir, "skills");
  mkdirSync(skillsDir, { recursive: true });
  const copied = [];
  const walk = (dir, depth = 0) => {
    if (depth > 6) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const full = join(dir, entry.name);
      if (existsSync(join(full, "SKILL.md"))) {
        const targetDir = join(skillsDir, entry.name);
        mkdirSync(targetDir, { recursive: true });
        copyFileSync(join(full, "SKILL.md"), join(targetDir, "SKILL.md"));
        copied.push(entry.name);
        continue;
      }
      walk(full, depth + 1);
    }
  };
  walk(sourceRoot);
  copied.sort();

  return {
    ok: true,
    configFile: configPaths.file,
    backup,
    mcpConfigured: true,
    skillsDir,
    skillsCopied: copied,
  };
}
