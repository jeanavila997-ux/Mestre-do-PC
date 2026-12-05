import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  isRedePrivada,
  normalizarPorta,
  loadLabHosts,
  listLabHosts,
  labHostStatus,
  listScopeFiles,
} from "../tools/wifi-labhost.js";

/* ---------- validação de endereço ---------- */

test("isRedePrivada aceita IP privado/loopback e recusa IP público", () => {
  for (const ok of ["10.0.0.5", "192.168.10.20", "172.16.3.4", "172.31.255.1", "127.0.0.1", "169.254.1.1"]) {
    assert.equal(isRedePrivada(ok), true, `deveria aceitar ${ok}`);
  }
  for (const ruim of ["8.8.8.8", "1.1.1.1", "203.0.113.10", "172.32.0.1", "172.15.0.1"]) {
    assert.equal(isRedePrivada(ruim), false, `deveria recusar ${ruim}`);
  }
});

test("isRedePrivada: hostname interno aceito, FQDN externo só com opt-in", () => {
  for (const ok of ["kali", "lab-host.local", "kali.lab", "ap.lan", "host.internal", "x.home", "y.corp"]) {
    assert.equal(isRedePrivada(ok), true, `deveria aceitar ${ok}`);
  }
  for (const ruim of ["evil.com", "kali.empresa.com.br", "github.com"]) {
    assert.equal(isRedePrivada(ruim), false, `deveria recusar ${ruim}`);
    assert.equal(isRedePrivada(ruim, { allowPublicDns: true }), true, "opt-in explícito libera");
  }
  // IP público NÃO é liberado nem com opt-in
  assert.equal(isRedePrivada("8.8.8.8", { allowPublicDns: true }), false);
});

test("isRedePrivada recusa lixo", () => {
  for (const ruim of ["", null, undefined, "a b", "1.2.3", "999.1.1.1", "-flag", "x;rm -rf /"]) {
    assert.equal(isRedePrivada(ruim), false, `deveria recusar ${JSON.stringify(ruim)}`);
  }
});

test("normalizarPorta valida faixa e aplica padrão", () => {
  assert.equal(normalizarPorta(undefined), 22);
  assert.equal(normalizarPorta(""), 22);
  assert.equal(normalizarPorta(2222), 2222);
  assert.equal(normalizarPorta(null, 5985), 5985);
  for (const ruim of [0, -1, 65536, "abc", 1.5]) {
    assert.throws(() => normalizarPorta(ruim), /porta inválida/, `deveria rejeitar ${ruim}`);
  }
});

/* ---------- cadastro ---------- */

async function cadastroTemp(conteudo) {
  const dir = await mkdtemp(join(tmpdir(), "wifi-lab-"));
  const file = join(dir, "lab-hosts.json");
  await writeFile(file, typeof conteudo === "string" ? conteudo : JSON.stringify(conteudo), "utf8");
  return file;
}

function hostValido(extra = {}) {
  return {
    id: "lab-kali-01",
    name: "Kali",
    kind: "linux",
    enabled: true,
    address: "192.168.10.20",
    transport: "ssh",
    username: "kali",
    ...extra,
  };
}

test("loadLabHosts: cadastro ausente devolve erro claro (não lança)", async () => {
  const r = await loadLabHosts({ caminho: join(tmpdir(), `nao-existe-${Date.now()}.json`) });
  assert.equal(r.ok, false);
  assert.match(r.reason, /cadastro ausente/);
  assert.deepEqual(r.hosts, []);
});

test("loadLabHosts: JSON inválido e sem array 'hosts' são reportados", async () => {
  const ruim1 = await cadastroTemp("{lixo");
  assert.match((await loadLabHosts({ caminho: ruim1 })).reason, /não é JSON válido/);

  const ruim2 = await cadastroTemp({ hosts: "nao-e-array" });
  assert.match((await loadLabHosts({ caminho: ruim2 })).reason, /falta o array/);
});

test("loadLabHosts: aceita host válido e deriva porta do transporte", async () => {
  const f = await cadastroTemp({ hosts: [hostValido()] });
  const r = await loadLabHosts({ caminho: f });
  assert.equal(r.ok, true);
  assert.equal(r.count, 1);
  assert.equal(r.hosts[0].port, 22);
  assert.equal(r.hosts[0].transport, "ssh");
  assert.equal(r.hosts[0]._username, "kali", "username fica interno");
});

test("loadLabHosts: separa inválidos sem derrubar os válidos", async () => {
  const f = await cadastroTemp({
    hosts: [
      hostValido({ id: "bom-1" }),
      hostValido({ id: "ruim-ip", address: "8.8.8.8" }),
      hostValido({ id: "ruim-id!!", address: "10.0.0.1" }),
      hostValido({ id: "bom-2", address: "kali.lab" }),
      { address: "10.0.0.3" }, // sem id
    ],
  });
  const r = await loadLabHosts({ caminho: f });
  assert.equal(r.count, 2);
  assert.deepEqual(r.hosts.map((h) => h.id), ["bom-1", "bom-2"]);
  assert.equal(r.invalid.length, 3);
});

test("loadLabHosts: allowPublicDns marca o host como fora da rede privada", async () => {
  const f = await cadastroTemp({
    hosts: [hostValido({ id: "vpn", address: "kali.empresa.com.br", allowPublicDns: true })],
  });
  const r = await loadLabHosts({ caminho: f });
  assert.equal(r.count, 1);
  assert.equal(r.hosts[0].publicDns, true);
});

/* ---------- list ---------- */

test("listLabHosts não expõe username nem senha", async () => {
  const f = await cadastroTemp({ hosts: [hostValido({ password: "segredo" })] });
  const r = await listLabHosts({ caminho: f });
  assert.equal(r.ok, true);
  assert.equal(r.count, 1);
  const texto = JSON.stringify(r);
  assert.equal(texto.includes("segredo"), false, "senha não pode vazar");
  assert.equal(texto.includes('"kali"'), false, "username não entra na saída pública");
  assert.equal(r.hosts[0].hasUsername, true);
});

/* ---------- status ---------- */

test("labHostStatus: sem cadastro devolve registered=false com dica", async () => {
  const r = await labHostStatus({ caminho: join(tmpdir(), `nada-${Date.now()}.json`) });
  assert.equal(r.registered, false);
  assert.match(r.hint, /Camada B/);
});

test("labHostStatus: host inexistente lista os disponíveis", async () => {
  const f = await cadastroTemp({ hosts: [hostValido({ id: "lab-1" })] });
  const r = await labHostStatus({ caminho: f, hostId: "nao-existe", probe: false });
  assert.equal(r.registered, false);
  assert.deepEqual(r.available, ["lab-1"]);
});

test("labHostStatus: probe desligado não toca na rede", async () => {
  const f = await cadastroTemp({ hosts: [hostValido()] });
  const r = await labHostStatus({ caminho: f, probe: false });
  assert.equal(r.ok, true);
  assert.equal(r.registered, true);
  assert.equal(r.probed, false);
  assert.equal(r.reachable, null);
});

test("labHostStatus: host desabilitado não é sondado", async () => {
  const f = await cadastroTemp({ hosts: [hostValido({ enabled: false })] });
  const r = await labHostStatus({ caminho: f, probe: true });
  assert.equal(r.registered, true);
  assert.equal(r.reachable, null);
  assert.match(r.reason, /desabilitado/);
});

test("labHostStatus: probe em porta fechada do loopback reporta sem lançar", async () => {
  const f = await cadastroTemp({
    hosts: [hostValido({ id: "local", address: "127.0.0.1", port: 1 })],
  });
  const r = await labHostStatus({ caminho: f, hostId: "local", probe: true, timeoutMs: 800 });
  assert.equal(r.registered, true);
  assert.equal(r.probed, true);
  assert.equal(r.reachable, false, "porta 1 fechada");
  assert.equal(typeof r.reason, "string");
  assert.ok(Number.isFinite(r.latencyMs));
  assert.match(r.nextStep, /verifique/);
});

test("labHostStatus: porta inválida no argumento é rejeitada", async () => {
  const f = await cadastroTemp({ hosts: [hostValido()] });
  const r = await labHostStatus({ caminho: f, probe: false, port: 70000 });
  assert.equal(r.ok, false);
  assert.match(r.reason, /porta inválida/);
});

/* ---------- escopos ---------- */

test("listScopeFiles lista os .json do diretório de escopo", async () => {
  const nomes = await listScopeFiles();
  assert.ok(Array.isArray(nomes));
  for (const e of nomes) {
    assert.match(e.name, /\.json$/);
    assert.match(e.path, /^wifi\/scope\//);
  }
});
