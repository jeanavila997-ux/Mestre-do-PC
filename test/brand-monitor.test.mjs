import test from "node:test";
import assert from "node:assert/strict";

import {
  buildFindings,
  computeScore,
  diffSnapshots,
  evaluateSecurity,
  normalizeQueries,
  parseArgs,
  renderReport,
} from "../scripts/brand-monitor.mjs";

const FULL_HEADERS = {
  "strict-transport-security": "max-age=31536000",
  "content-security-policy": "default-src 'self'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "geolocation=()",
};

test("evaluateSecurity lista headers ausentes e CSP fraca", () => {
  const empty = evaluateSecurity({});
  assert.deepEqual(empty.missing, [
    "HSTS",
    "CSP",
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Permissions-Policy",
  ]);

  const weak = evaluateSecurity({ "content-security-policy": "upgrade-insecure-requests" });
  assert.ok(weak.missing.includes("CSP forte (default-src/script-src)"));
  assert.equal(weak.cspWeak, true);

  const full = evaluateSecurity(FULL_HEADERS);
  assert.deepEqual(full.missing, []);
});

test("computeScore premia postura completa e penaliza gaps", () => {
  const perfect = computeScore({
    security: evaluateSecurity(FULL_HEADERS),
    dmarcPolicy: "reject",
    caa: true,
    dnssec: true,
    poweredBy: "",
  });
  assert.equal(perfect, 100);

  const weak = computeScore({
    security: evaluateSecurity({}),
    dmarcPolicy: "none",
    caa: false,
    dnssec: false,
    poweredBy: "PHP/8.3.37",
  });
  assert.equal(weak, 20);
  assert.ok(weak < perfect);
});

test("diffSnapshots sem anterior é baseline e não alerta", () => {
  const result = diffSnapshots(null, {});
  assert.equal(result.baseline, true);
  assert.deepEqual(result.alerts, []);
});

test("diffSnapshots detecta mudanças relevantes", () => {
  const previous = {
    score: 80,
    serp: { q: { results: [{ link: "https://a" }] } },
    news: {},
    certs: { "d.com": { count: 1, names: ["d.com"] } },
    dns: {
      "d.com": { variant: false, A: ["1.1.1.1"], dmarc: ["v=DMARC1; p=none"] },
      "d.net": { variant: true, status: "free" },
    },
    tls: { "d.com": { validTo: "Jan 1", san: ["d.com"] } },
    http: { "d.com": { status: 200, title: "A", security: { missing: ["HSTS"] } } },
  };
  const next = {
    score: 60,
    serp: { q: { results: [{ link: "https://a" }, { link: "https://b", title: "B" }] } },
    news: {},
    certs: { "d.com": { count: 1, names: ["d.com", "www.d.com"] } },
    dns: {
      "d.com": { variant: false, A: ["2.2.2.2"], dmarc: ["v=DMARC1; p=none"] },
      "d.net": { variant: true, status: "registered" },
    },
    tls: { "d.com": { validTo: "Feb 1", san: ["d.com", "www.d.com"] } },
    http: { "d.com": { status: 500, title: "B", security: { missing: ["HSTS", "X-Frame-Options"] } } },
  };

  const { alerts } = diffSnapshots(previous, next);
  const kinds = alerts.map((alert) => alert.kind);
  assert.ok(kinds.includes("serp"));
  assert.ok(kinds.includes("cert"));
  assert.ok(kinds.includes("variant"));
  assert.ok(kinds.includes("dns"));
  assert.ok(kinds.includes("tls"));
  assert.ok(kinds.includes("http"));
  assert.ok(kinds.includes("score"));
  assert.equal(alerts.find((alert) => alert.kind === "variant").severity, "high");
  assert.equal(alerts.find((alert) => alert.kind === "cert").severity, "high");
});

test("diffSnapshots não alerta quando nada mudou", () => {
  const snapshot = {
    score: 50,
    serp: {},
    news: {},
    certs: {},
    dns: {},
    tls: {},
    http: {},
  };
  assert.deepEqual(diffSnapshots(snapshot, structuredClone(snapshot)).alerts, []);
});

test("buildFindings sinaliza DMARC fraco, headers, índice e variante", () => {
  const config = {
    primaryDomains: ["example.com"],
    variantDomains: ["example.net"],
    ownedDomains: ["example.com"],
  };
  const snapshot = {
    posture: {
      "example.com": { dmarc: "none", caa: false, dnssec: false, missing: ["HSTS"], title: "Página padrão", score: 40 },
    },
    serp: { "site:example.com": { results: [] } },
    dns: { "example.com": { variant: false }, "example.net": { variant: true, status: "registered" } },
  };

  const messages = buildFindings(snapshot, config).map((finding) => finding.message).join("\n");
  assert.match(messages, /DMARC none/);
  assert.match(messages, /Sem CAA/);
  assert.match(messages, /Headers ausentes/);
  assert.match(messages, /não indexado/);
  assert.match(messages, /Variante example.net/);
});

test("normalizeQueries aceita string e objeto com tbs", () => {
  assert.deepEqual(normalizeQueries(["a", { query: "b", tbs: "li:1" }]), [
    { query: "a", tbs: "" },
    { query: "b", tbs: "li:1" },
  ]);
  assert.throws(() => normalizeQueries([{ tbs: "li:1" }]), /Consulta inválida/);
});

test("parseArgs aceita as flags do monitor", () => {
  const options = parseArgs(["--offline", "--quiet", "--config", "x.json", "--data-dir", "d"]);
  assert.equal(options.offline, true);
  assert.equal(options.quiet, true);
  assert.equal(options.config, "x.json");
  assert.equal(options.dataDir, "d");
  assert.throws(() => parseArgs(["--nope"]), /desconhecida/);
});

test("renderReport inclui score, alertas e tabelas", () => {
  const snapshot = {
    brand: "example",
    generatedAt: "2026-12-07T00:00:00.000Z",
    score: 25,
    baseline: false,
    alerts: [{ severity: "high", kind: "variant", message: "Variante registrada" }],
    findings: [{ severity: "warn", kind: "email", message: "DMARC none" }],
    serp: { q: { status: "Success", total_results: 1, results: [{ link: "https://a" }] } },
    news: {},
    dns: { "example.net": { variant: true, status: "registered" } },
    posture: { "example.com": { score: 25, dmarc: "none", caa: false, dnssec: false, missing: ["HSTS"], title: "Página padrão" } },
    certs: { "example.com": { count: 1, names: ["example.com"] } },
  };
  const report = renderReport(snapshot, { baseline: false, alerts: snapshot.alerts });
  assert.match(report, /# Monitor de marca — example/);
  assert.match(report, /Score: \*\*25\/100\*\*/);
  assert.match(report, /\[HIGH\]/);
  assert.match(report, /DMARC none/);
  assert.match(report, /Certificados/);
});
