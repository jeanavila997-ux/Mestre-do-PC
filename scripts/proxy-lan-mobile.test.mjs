import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { forwardHeaders, createProxyServer } from "./proxy-lan-mobile.mjs";

const target = { host: "127.0.0.1", port: 7777 };

test("ponte sobrescreve X-Forwarded-For forjado pelo cliente com o IP real", () => {
  const h = forwardHeaders({ "x-forwarded-for": "127.0.0.1", accept: "*/*" }, "192.168.0.50", target);
  assert.equal(h["x-forwarded-for"], "192.168.0.50");
  assert.equal(h.accept, "*/*");
  assert.equal(h.host, "127.0.0.1:7777");
});

test("ponte nunca deixa X-Forwarded-For vazio, mesmo sem IP do socket", () => {
  for (const remote of [undefined, null, ""]) {
    const h = forwardHeaders({}, remote, target);
    assert.ok(h["x-forwarded-for"], "sem XFF o launcher veria loopback direto");
  }
});

test("ponte remove cabeçalhos hop-by-hop", () => {
  const h = forwardHeaders({ connection: "keep-alive", "proxy-authorization": "x", upgrade: "websocket" }, "10.0.0.2", target);
  assert.equal(h.connection, undefined);
  assert.equal(h["proxy-authorization"], undefined);
  assert.equal(h.upgrade, undefined);
});

test("pedido pela ponte chega ao launcher marcado como vindo de proxy", async () => {
  let seen;
  const upstream = http.createServer((req, res) => {
    seen = req.headers;
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const proxy = createProxyServer({ targetHost: "127.0.0.1", targetPort: upstream.address().port });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  try {
    const res = await fetch(`http://127.0.0.1:${proxy.address().port}/`, {
      headers: {
        "sec-fetch-dest": "document",
        "sec-fetch-mode": "navigate",
        "sec-fetch-site": "none",
      },
    });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "ok");
    assert.ok(seen["x-forwarded-for"], "launcher precisa receber X-Forwarded-For para não tratar como loopback");
    assert.match(seen["x-forwarded-for"], /127\.0\.0\.1|::1/);
  } finally {
    proxy.close();
    upstream.close();
  }
});
