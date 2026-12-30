// Lê o token MCP local para clientes que falam com o launcher.
import { getEnvLocalPath } from "../mcp-server/auth/local-token.js";
import { readFile } from "node:fs/promises";

export async function readLocalToken() {
  if (process.env.MESTRE_LOCAL_MCP_TOKEN) return process.env.MESTRE_LOCAL_MCP_TOKEN;
  try {
    const conteudo = await readFile(getEnvLocalPath(), "utf8");
    return conteudo.match(/^\s*MESTRE_LOCAL_MCP_TOKEN\s*=\s*"?([^"\r\n]+?)"?\s*$/m)?.[1] ?? "";
  } catch {
    return "";
  }
}
