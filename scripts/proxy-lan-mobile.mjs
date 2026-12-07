#!/usr/bin/env node
/**
 * Ponte LAN para o celular. O launcher só escuta 127.0.0.1:7777.
 * Este processo publica 0.0.0.0:7781 → 127.0.0.1:7777.
 * Uso: node scripts/proxy-lan-mobile.mjs
 *
 * Segurança: a conexão que chega ao launcher sai deste processo, então o
 * socket dele é sempre 127.0.0.1. Sem X-Forwarded-For, o launcher tratava
 * qualquer aparelho da rede como o próprio PC: pegava o token de sessão no
 * HTML e rodava /run, /modo-livre e aprovações sem o token mobile. A ponte
 * agora sempre grava o IP real em X-Forwarded-For (o valor mandado pelo
 * cliente é descartado), e o launcher passa a exigir MESTRE_MOBILE_TOKEN.
 */
import http from "node:http";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const HOP_BY_HOP = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"]);

/** Cabeçalhos repassados ao launcher: sem hop-by-hop e com o IP real do cliente. */
export function forwardHeaders(reqHeaders, remoteAddress, target) {
  const headers = { ...reqHeaders, host: `${target.host}:${target.port}` };
  for (const name of HOP_BY_HOP) delete headers[name];
  // Nunca confia no X-Forwarded-For do cliente: sobrescreve com o socket real.
  // O IP nunca é vazio, porque um valor vazio faria o launcher ver loopback direto.
  headers["x-forwarded-for"] = String(remoteAddress || "desconhecido");
  return headers;
}

export function createProxyServer({ targetHost = "127.0.0.1", targetPort = 7777 } = {}) {
  const target = { host: targetHost, port: targetPort };
  return http.createServer((req, res) => {
    const opts = {
      hostname: target.host,
      port: target.port,
      path: req.url,
      method: req.method,
      headers: forwardHeaders(req.headers, req.socket?.remoteAddress, target),
    };
    const upstream = http.request(opts, (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    });
    upstream.on("error", (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      }
      res.end(`proxy: ${err.message}`);
    });
    req.pipe(upstream);
  });
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const TARGET_HOST = "127.0.0.1";
  const TARGET_PORT = Number(process.env.MPC_PORT || "7777");
  const LISTEN_HOST = process.env.MOBILE_PROXY_HOST || "0.0.0.0";
  const LISTEN_PORT = Number(process.env.MOBILE_PROXY_PORT || "7781");
  if (!process.env.MESTRE_MOBILE_TOKEN) {
    console.warn("[SEGURANÇA] MESTRE_MOBILE_TOKEN não está definido aqui. Se o launcher também não tiver, ele recusa tudo que vier pela ponte.");
  }
  const server = createProxyServer({ targetHost: TARGET_HOST, targetPort: TARGET_PORT });
  server.on("error", (err) => {
    console.error(err.message);
    process.exit(1);
  });
  server.listen(LISTEN_PORT, LISTEN_HOST, () => {
    console.log(`MOBILE_PROXY http://${LISTEN_HOST}:${LISTEN_PORT} -> http://${TARGET_HOST}:${TARGET_PORT}`);
  });
}
