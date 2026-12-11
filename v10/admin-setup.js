// Cria ou troca a senha do administrador do Mestre do PC.
//
// Rode no seu próprio terminal, para a senha nunca passar por chat ou logs:
//   node v10\admin-setup.js
// A senha digitada não aparece na tela.

import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { criarAdminAuth } from "./security/admin-auth.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ARQUIVO = join(__dirname, "..", "data", "admin.json");

function perguntar(texto) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question(texto, (resposta) => {
      rl.close();
      resolve(resposta);
    });
  });
}

/** Lê uma linha sem eco. Em terminal sem modo "raw", cai para leitura normal. */
function perguntarOculto(texto) {
  process.stdout.write(texto);
  if (!process.stdin.isTTY) {
    return perguntar("").then((r) => r);
  }
  return new Promise((resolve) => {
    let buffer = "";
    const onData = (chunk) => {
      for (const c of String(chunk)) {
        if (c === "\r" || c === "\n") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener("data", onData);
          process.stdout.write("\n");
          return resolve(buffer);
        }
        if (c === "\u0003") {
          process.stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (c === "\u007f" || c === "\b") buffer = buffer.slice(0, -1);
        else buffer += c;
      }
    };
    process.stdin.setRawMode(true);
    process.stdin.setEncoding("utf8");
    process.stdin.resume();
    process.stdin.on("data", onData);
  });
}

const usuario = (await perguntar("Usuário do administrador [admin]: ")).trim() || "admin";
const senha1 = await perguntarOculto("Nova senha (mínimo 10 caracteres): ");
const senha2 = await perguntarOculto("Repita a senha: ");

if (senha1 !== senha2) {
  console.error("As senhas não conferem. Nada foi alterado.");
  process.exit(1);
}

try {
  const auth = criarAdminAuth({ arquivo: ARQUIVO });
  await auth.definirSenha(usuario, senha1);
  console.log(`Administrador "${usuario}" configurado em data/admin.json (a senha fica só como hash).`);
  console.log("Reinicie o launcher para encerrar sessões antigas.");
} catch (erro) {
  console.error(`Falha: ${erro.message}`);
  process.exit(1);
}
