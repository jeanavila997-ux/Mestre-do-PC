#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
================================================================================
VERIFICADOR QUÂNTUM DE ARQUIVOS  ·  v2.0 (fusão: segredos + anti-padrões + DAG + baseline)
================================================================================
Auditoria forense + inventário + grafo de dependências + scanner de segredos.
Zero dependências externas. Idempotente. Suporta baseline para detecção de drift.

Uso:
    python verificador_quantum.py <pasta>
    python verificador_quantum.py <pasta> --format md|json|both
    python verificador_quantum.py <pasta> --baseline manifest.json
    python verificador_quantum.py <pasta> --max-size 10 --out ./audit

Exit codes:
    0 = OK  |  1 = achados ALTO/CRÍTICO  |  2 = erro de execução
================================================================================
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# ------------------------------------------------------------------------------
# CONFIGURAÇÃO (editável conforme a política do projeto)
# ------------------------------------------------------------------------------
EXCLUDE_DIRS = {
    ".git", ".svn", ".hg", "node_modules", "__pycache__", ".venv", "venv",
    "env", "dist", "build", ".idea", ".vscode", "target", "vendor",
    ".pytest_cache", ".mypy_cache", ".next", ".nuxt", "coverage", ".tox",
    ".terraform", ".cache", "logs", "tmp",
    "_audit",  # saída padrão desta ferramenta
}
EXCLUDE_EXT = {
    ".pyc", ".pyo", ".so", ".dll", ".exe", ".bin", ".jpg", ".jpeg",
    ".png", ".gif", ".ico", ".svg", ".pdf", ".zip", ".tar", ".gz",
    ".7z", ".mp4", ".mp3", ".woff", ".woff2", ".ttf", ".eot",
    ".lock",
}
TEXT_EXT = {
    ".py", ".js", ".ts", ".jsx", ".tsx", ".go", ".rs", ".java", ".rb",
    ".php", ".cs", ".cpp", ".c", ".h", ".hpp", ".swift", ".kt", ".scala",
    ".sh", ".bash", ".zsh", ".ps1", ".bat",
    ".yaml", ".yml", ".json", ".toml", ".ini", ".env", ".conf", ".cfg",
    ".md", ".txt", ".rst", ".sql", ".html", ".css", ".scss", ".sass",
    ".xml", ".tf", ".tfvars",
}
DEFAULT_MAX_SIZE_MB = 5

# ------------------------------------------------------------------------------
# PADRÕES DE SEGREDOS (classificação de severidade)
# ------------------------------------------------------------------------------
SECRET_PATTERNS: list[tuple[str, re.Pattern, str]] = [
    ("aws_access_key",    re.compile(r"AKIA[0-9A-Z]{16}"), "CRÍTICO"),
    ("aws_secret",        re.compile(r"(?i)aws_secret_access_key\s*[:=]\s*['\"]?[A-Za-z0-9/+=]{40}"), "CRÍTICO"),
    ("github_token",      re.compile(r"gh[pousr]_[A-Za-z0-9]{36,}"), "CRÍTICO"),
    ("slack_token",       re.compile(r"xox[baprs]-[A-Za-z0-9-]{10,}"), "ALTO"),
    ("google_api_key",    re.compile(r"AIza[0-9A-Za-z\-_]{35}"), "ALTO"),
    ("stripe_live",       re.compile(r"sk_live_[0-9a-zA-Z]{24,}"), "CRÍTICO"),
    ("stripe_test",       re.compile(r"sk_test_[0-9a-zA-Z]{24,}"), "ALTO"),
    ("private_key_pem",   re.compile(r"-----BEGIN (RSA |EC |DSA |OPENSSH |)PRIVATE KEY-----"), "CRÍTICO"),
    ("jwt",               re.compile(r"eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}"), "ALTO"),
    ("db_url_with_creds", re.compile(r"(?i)(mysql|postgres(ql)?|mongodb|redis)://[^:\s]+:[^@\s]+@"), "CRÍTICO"),
    ("password_assignment", re.compile(r"(?i)(password|passwd|pwd|secret|token|api_key|apikey)\s*[:=]\s*['\"][^'\"]{6,}['\"]"), "MÉDIO"),
    ("generic_bearer",    re.compile(r"(?i)Bearer\s+[A-Za-z0-9\-._~+/]{20,}"), "MÉDIO"),
    ("env_secret_line",   re.compile(r"^[A-Z_][A-Z0-9_]*(SECRET|TOKEN|KEY|PASS)[A-Z0-9_]*\s*=\s*[^\s#]{8,}$", re.MULTILINE), "ALTO"),
]

# ------------------------------------------------------------------------------
# PADRÕES DE IMPORTS (para o DAG)
# ------------------------------------------------------------------------------
IMPORT_RULES: dict[str, list[re.Pattern]] = {
    ".py": [re.compile(r"^\s*from\s+([\w\.]+)\s+import", re.MULTILINE),
            re.compile(r"^\s*import\s+([\w\.]+)", re.MULTILINE)],
    ".js": [re.compile(r"""(?:import\s+(?:[^'"]+\s+from\s+)?|require\s*\(\s*)['"]([^'"]+)['"]""")],
    ".ts": [re.compile(r"""(?:import\s+(?:[^'"]+\s+from\s+)?|require\s*\(\s*)['"]([^'"]+)['"]""")],
    ".tsx": [re.compile(r"""(?:import\s+(?:[^'"]+\s+from\s+)?)['"]([^'"]+)['"]""")],
    ".jsx": [re.compile(r"""(?:import\s+(?:[^'"]+\s+from\s+)?)['"]([^'"]+)['"]""")],
    ".go": [re.compile(r'^\s*(?:import\s+)?"([\w\-\./]+)"', re.MULTILINE)],
    ".rs": [re.compile(r"^\s*(?:use|extern\s+crate)\s+([\w:]+)", re.MULTILINE)],
}


# ------------------------------------------------------------------------------
# PADRÕES DE CÓDIGO PERIGOSO (anti-padrões OWASP) — gancho de extensão #4
# ------------------------------------------------------------------------------
DANGER_PATTERNS: list[tuple[str, re.Pattern, frozenset, str]] = [
    # Só detecta o texto "eval(" / "exec(" no código analisado; não executa nada.
    ("eval()",              re.compile(r"\beval\s*\("), frozenset({".py", ".js", ".ts", ".php", ".rb"}), "ALTO"),
    ("exec()",              re.compile(r"\bexec\s*\("), frozenset({".py", ".php"}), "ALTO"),
    ("sql_concatenacao",    re.compile(r"(?i)(SELECT|INSERT|UPDATE|DELETE)[^\n]*(\+|\.\s*\$|%s.*%|f['\"])"), frozenset({".py", ".js", ".ts", ".php", ".java", ".cs"}), "ALTO"),
    ("shell_ou_os_system",  re.compile(r"(shell\s*=\s*True|os\.system\s*\(|child_process)"), frozenset({".py", ".js", ".ts"}), "MÉDIO"),
    ("tls_desligado",       re.compile(r"(verify\s*=\s*False|rejectUnauthorized\s*:\s*false|InsecureSkipVerify)"), frozenset({".py", ".js", ".ts", ".go"}), "ALTO"),
    # Só atribuição literal de debug (debug=True / DEBUG_MODE=true). Não marca
    # gates por ambiente como `app.debug = os.environ.get(...)` (falso positivo).
    ("debug_ligado",        re.compile(r"(?i)(debug\s*=\s*True|DEBUG_MODE\s*=\s*true)"), frozenset({".py", ".js", ".ts", ".env", ".ini", ".yml", ".yaml"}), "MÉDIO"),
    ("cors_aberto",         re.compile(r"Access-Control-Allow-Origin['\"]?\s*[:=]\s*['\"]?\*"), frozenset({".py", ".js", ".ts", ".go", ".java"}), "MÉDIO"),
    ("chmod_permissivo",    re.compile(r"chmod\s+(777|666)"), frozenset({".sh", ".bash"}), "MÉDIO"),
    ("curl_pipe_shell",     re.compile(r"curl[^\n|]*\|\s*(sudo\s+)?(ba)?sh"), frozenset({".sh", ".bash", ".md"}), "ALTO"),
]

SEVERITY_ORDER = {"CRÍTICO": 4, "ALTO": 3, "MÉDIO": 2, "BAIXO": 1}

# ==============================================================================
# MOTOR: funções puras, testáveis, idempotentes
# ==============================================================================
def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    try:
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(65536), b""):
                h.update(chunk)
        return h.hexdigest()
    except OSError:
        return "ERROR"


def is_binary(path: Path) -> bool:
    try:
        with open(path, "rb") as f:
            return b"\x00" in f.read(8192)
    except OSError:
        return True


def read_text(path: Path, max_size: int) -> str | None:
    try:
        if path.stat().st_size > max_size:
            return None
        if is_binary(path):
            return None
        return path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return None


def walk_project(root: Path):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames
                       if d not in EXCLUDE_DIRS and not d.startswith(".")]
        for fn in filenames:
            p = Path(dirpath) / fn
            if p.suffix.lower() in EXCLUDE_EXT:
                continue
            yield p


def scan_secrets(content: str) -> list[dict[str, Any]]:
    found = []
    for name, pattern, severity in SECRET_PATTERNS:
        for m in pattern.finditer(content):
            line_no = content[:m.start()].count("\n") + 1
            snippet = content[m.start():m.end()][:120].replace("\n", " ")
            # Redação defensiva: nunca exponha o segredo inteiro no relatório
            redacted = snippet[:8] + "…" + snippet[-4:] if len(snippet) > 16 else "***"
            found.append({
                "type": name,
                "severity": severity,
                "line": line_no,
                "redacted": redacted,
            })
    return found


def scan_dangers(content: str, ext: str) -> list[dict[str, Any]]:
    found = []
    for name, pattern, exts, severity in DANGER_PATTERNS:
        if ext.lower() not in exts:
            continue
        for m in pattern.finditer(content):
            line_no = content[:m.start()].count("\n") + 1
            lines = content.splitlines()
            snippet = lines[line_no - 1].strip()[:120] if line_no - 1 < len(lines) else ""
            found.append({
                "type": name,
                "severity": severity,
                "line": line_no,
                "snippet": snippet,
            })
    return found


def extract_imports(content: str, suffix: str) -> list[str]:
    rules = IMPORT_RULES.get(suffix.lower(), [])
    deps: set[str] = set()
    for rule in rules:
        for m in rule.finditer(content):
            token = next((g for g in m.groups() if g), None)
            if token:
                # Separa "a.b.c" ou "a, b" em módulos atômicos
                for part in re.split(r"[,;\s]+", token.strip()):
                    if part:
                        deps.add(part.split(".")[0])
    return sorted(deps)


def classify_risk(secrets: list[dict], file_ext: str) -> str:
    if not secrets:
        return "BAIXO"
    top = max(SEVERITY_ORDER[s["severity"]] for s in secrets)
    for sev, val in SEVERITY_ORDER.items():
        if val == top:
            return sev
    return "BAIXO"


# ==============================================================================
# ORQUESTRADOR
# ==============================================================================
def analyze(root: Path, max_size_bytes: int) -> dict[str, Any]:
    report: dict[str, Any] = {
        "meta": {
            "root": str(root.resolve()),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "tool_version": "2.0",
        },
        "inventory": [],
        "secrets": [],
        "dangers": [],
        "dependencies": {},
        "cycles": [],
        "stats": defaultdict(int),
        "risks": {"CRÍTICO": 0, "ALTO": 0, "MÉDIO": 0, "BAIXO": 0},
    }

    file_deps: dict[str, list[str]] = defaultdict(list)
    module_to_files: dict[str, list[str]] = defaultdict(list)
    # severidade por arquivo (pior achado) — evita contar o mesmo arquivo 2x
    # quando ele tem tanto segredo quanto anti-padrão
    file_severity: dict[str, str] = {}

    for path in walk_project(root):
        try:
            stat = path.stat()
        except OSError:
            continue
        rel = str(path.relative_to(root))
        ext = path.suffix.lower()
        entry = {
            "path": rel,
            "size": stat.st_size,
            "mtime": datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat(),
            "sha256": sha256_file(path),
            "kind": "texto" if ext in TEXT_EXT else "binário",
            "ext": ext or "(sem extensão)",
        }
        report["inventory"].append(entry)
        report["stats"]["total_files"] += 1
        report["stats"]["total_bytes"] += stat.st_size
        report["stats"][f"ext{ext or '(none)'}"] += 1

        if ext in TEXT_EXT:
            content = read_text(path, max_size_bytes)
            if content is not None:
                secrets = scan_secrets(content)
                if secrets:
                    severity = classify_risk(secrets, ext)
                    report["secrets"].append({
                        "file": rel,
                        "overall_severity": severity,
                        "findings": secrets,
                    })

                dangers = scan_dangers(content, ext)
                if dangers:
                    sev_count = defaultdict(int)
                    for d in dangers:
                        sev_count[d["severity"]] += 1
                    worst = max(sev_count, key=lambda s: SEVERITY_ORDER[s])
                    report["dangers"].append({"file": rel, "overall_severity": worst, "findings": dangers})
                if secrets or dangers:
                    file_severity[rel] = max(
                        (file_severity.get(rel, "BAIXO"), severity if secrets else None),
                        key=lambda s: SEVERITY_ORDER[s or "BAIXO"],
                    )

                imports = extract_imports(content, ext)
                if imports:
                    file_deps[rel] = imports
                    for mod in imports:
                        module_to_files[mod].append(rel)

    for sev in file_severity.values():
        report["risks"][sev] += 1
    report["file_severity_counts"] = dict(report["risks"])
    report["dependencies"] = dict(file_deps)
    report["module_index"] = dict(module_to_files)

    # Detecção de ciclos: para cada módulo importado, descobrir o(s) arquivo(s)
    # que o implementam (raiz do nome do .py). Sem isso, os vizinhos ficam
    # como nomes de módulo ("db") enquanto os nós do grafo são caminhos
    # ("src\\app.py"), e nenhum ciclo é detectado.
    py_impl: dict[str, str] = {}
    report.setdefault("inventory", [])
    for entry in report["inventory"]:
        p = entry.get("path", "")
        if not p.lower().endswith(".py"):
            continue
        stem = p.replace("\\", "/").rsplit("/", 1)[-1][:-3]
        if stem == "__init__":
            segs = p.replace("\\", "/").split("/")
            if len(segs) > 1:
                py_impl.setdefault(segs[-2], p)
        else:
            py_impl.setdefault(stem, p)
    local_deps: dict[str, set[str]] = {}
    for src, deps in file_deps.items():
        targets = {py_impl[m] for m in deps if m in py_impl and py_impl[m] != src}
        if targets:
            local_deps[src] = targets
    report["cycles"] = detect_cycles(local_deps)

    # Ordena findings por severidade
    report["secrets"].sort(
        key=lambda x: SEVERITY_ORDER[x["overall_severity"]], reverse=True
    )
    report["dangers"].sort(
        key=lambda x: SEVERITY_ORDER[x["overall_severity"]], reverse=True
    )
    report["inventory"].sort(key=lambda x: x["path"])
    report["stats"] = dict(report["stats"])
    return report


def detect_cycles(graph: dict[str, set[str]]) -> list[list[str]]:
    """DFS simplificado: lista ciclos encontrados no grafo de imports."""
    cycles = []
    visited: set[str] = set()
    stack: list[str] = []
    on_stack: set[str] = set()

    def dfs(node: str):
        visited.add(node)
        stack.append(node)
        on_stack.add(node)
        for neigh in graph.get(node, ()):
            if neigh not in visited:
                dfs(neigh)
            elif neigh in on_stack:
                idx = stack.index(neigh)
                cycle = stack[idx:] + [neigh]
                if len(cycle) > 2:
                    cycles.append(cycle)
        stack.pop()
        on_stack.discard(node)

    for node in graph:
        if node not in visited:
            dfs(node)
    # deduplica
    seen = set()
    unique = []
    for c in cycles:
        key = frozenset(c)
        if key not in seen:
            seen.add(key)
            unique.append(c)
    return unique


def compare_baseline(current: dict, baseline: dict) -> dict[str, Any]:
    """Compara inventário atual contra baseline (detecta drift/adulteração)."""
    cur = {e["path"]: e["sha256"] for e in current["inventory"]}
    old = {e["path"]: e["sha256"] for e in baseline.get("inventory", [])}
    added = sorted(set(cur) - set(old))
    removed = sorted(set(old) - set(cur))
    modified = sorted(p for p in set(cur) & set(old) if cur[p] != old[p])
    return {"added": added, "removed": removed, "modified": modified}


# ==============================================================================
# RELATÓRIO MARKDOWN
# ==============================================================================
def to_markdown(report: dict, drift: dict | None = None) -> str:
    lines = []
    meta = report["meta"]
    lines.append("# Relatório de Auditoria Quântum\n")
    lines.append(f"**Raiz:** `{meta['root']}`  ")
    lines.append(f"**Executado em:** {meta['timestamp']}  ")
    lines.append(f"**Ferramenta:** v{meta['tool_version']}\n")

    # 1. Sumário executivo
    st = report["stats"]
    total = st.get("total_files", 0)
    size_mb = st.get("total_bytes", 0) / (1024 * 1024)
    critical = report["risks"]["CRÍTICO"]
    high = report["risks"]["ALTO"]
    lines.append("## 1. Sumário Executivo\n")
    lines.append(f"- **Arquivos analisados:** {total}")
    lines.append(f"- **Tamanho total:** {size_mb:.2f} MB")
    lines.append(f"- **Arquivos com segredos CRÍTICOS:** {critical}")
    lines.append(f"- **Arquivos com segredos ALTOS:** {high}")
    lines.append(f"- **Ciclos de dependência detectados:** {len(report['cycles'])}\n")

    # 2. Topologia
    lines.append("## 2. Mapa de Extração Forense (Topologia)\n")
    ext_counts = {k.replace("ext", ""): v for k, v in st.items()
                  if k.startswith("ext") and v > 0}
    lines.append("**Distribuição por extensão:**\n")
    lines.append("| Extensão | Arquivos |")
    lines.append("|---|---|")
    for ext, count in sorted(ext_counts.items(), key=lambda x: -x[1]):
        lines.append(f"| `{ext or '(sem)'}` | {count} |")
    lines.append("")

    # 3. Segredos
    lines.append("## 3. Auditoria de Segurança (Vazamentos Detectados)\n")
    if not report["secrets"]:
        lines.append("Nenhum segredo detectado pelos padrões conhecidos.\n")
    else:
        lines.append("| Arquivo | Severidade | Tipo | Linha | Amostra (redigida) |")
        lines.append("|---|---|---|---|---|")
        for item in report["secrets"]:
            for f in item["findings"]:
                lines.append(
                    f"| `{item['file']}` | **{f['severity']}** | {f['type']} "
                    f"| {f['line']} | `{f['redacted']}` |"
                )
        lines.append("")

    # 3b. Anti-padrões de código
    lines.append("## 3b. Anti-padrões de Código (OWASP)\n")
    if not report.get("dangers"):
        lines.append("Nenhum anti-padrão detectado.\n")
    else:
        lines.append("| Arquivo | Severidade | Padrão | Linha | Trecho |")
        lines.append("|---|---|---|---|---|")
        shown = 0
        for item in report["dangers"]:
            for f in item["findings"]:
                if shown >= 60:
                    break
                snippet = f["snippet"].replace("|", "\\|")
                lines.append(
                    f"| `{item['file']}` | **{f['severity']}** | {f['type']} "
                    f"| {f['line']} | `{snippet}` |"
                )
                shown += 1
        total_findings = sum(len(i["findings"]) for i in report["dangers"])
        if total_findings > 60:
            lines.append(f"\n_... e mais {total_findings - 60} achados._")
        lines.append("")

    # 4. Dependências
    lines.append("## 4. Grafo de Entrelaçamento (Dependências)\n")
    deps = report["dependencies"]
    if not deps:
        lines.append("_Nenhum import detectado nas linguagens suportadas._\n")
    else:
        lines.append(f"**Total de arquivos com imports:** {len(deps)}  ")
        lines.append(f"**Total de ciclos:** {len(report['cycles'])}\n")
        module_index = report.get("module_index", {})
        mods = sorted(module_index.items(), key=lambda x: -len(x[1]))
        hubs = mods if len(mods) <= 25 else mods[:10]
        if hubs:
            title = ("**Módulos mais referenciados (pontos de acoplamento):**\n"
                     if len(mods) <= 25 else
                     "**Top 10 módulos mais referenciados (pontos de acoplamento):**\n")
            lines.append(title)
            lines.append("| Módulo | # importadores |")
            lines.append("|---|---|")
            for mod, importers in hubs:
                lines.append(f"| `{mod}` | {len(importers)} |")
            if len(mods) > 25:
                lines.append(f"| _… e mais {len(mods) - 25} módulos_ | |")
            lines.append("")
        if report["cycles"]:
            lines.append("**Ciclos detectados:**\n")
            for c in report["cycles"]:
                lines.append(f"- `{' → '.join(c)}`")
            lines.append("")

    # 5. Drift (se baseline fornecido)
    if drift is not None:
        lines.append("## 5. Drift vs. Baseline\n")
        for key, label in [("added", "Adicionados"),
                           ("removed", "Removidos"),
                           ("modified", "Modificados")]:
            items = drift[key]
            lines.append(f"**{label}:** {len(items)}")
            for it in items[:20]:
                lines.append(f"- `{it}`")
            if len(items) > 20:
                lines.append(f"- … e mais {len(items) - 20}")
            lines.append("")

    # 6. Plano de ação
    lines.append("## 6. Plano de Ação Prioritário\n")
    if critical > 0:
        lines.append("1. 🔴 **Imediato (24h):** Rotacionar todas as credenciais CRÍTICAS vazadas "
                     "e remover do histórico (git filter-repo / BFG).")
    if high > 0:
        lines.append("2. 🟠 **Curto prazo (7 dias):** Migrar segredos ALTOS para cofre "
                     "(Vault, AWS Secrets Manager, dotenv + .gitignore).")
    if report["cycles"]:
        lines.append("3. 🟡 **Estrutural (30 dias):** Refatorar ciclos de dependência "
                     "via injeção/interface para quebrar o acoplamento.")
    if not (critical or high or report["cycles"]):
        lines.append("✅ Nenhum achado crítico. Manter baseline atualizado no CI.")
    lines.append("")

    return "\n".join(lines)


# ==============================================================================
# CLI
# ==============================================================================
def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        prog="verificador_quantum",
        description="Auditoria forense e grafo de dependências para qualquer projeto.",
    )
    ap.add_argument("path", type=Path, help="Raiz do projeto a analisar")
    ap.add_argument("--format", choices=["md", "json", "both"], default="both")
    ap.add_argument("--baseline", type=Path, help="Manifesto JSON de baseline para diff")
    ap.add_argument("--max-size", type=float, default=DEFAULT_MAX_SIZE_MB,
                    help=f"Tamanho máximo (MB) para ler arquivos de texto "
                         f"(default: {DEFAULT_MAX_SIZE_MB})")
    ap.add_argument("--out", type=Path, default=None,
                    help="Diretório de saída (default: <path>/_audit)")
    ap.add_argument("--fail-on", choices=["none", "high", "critical"], default="critical",
                    help="Exit code 1 se houver achados >= este nível")
    args = ap.parse_args(argv)

    if not args.path.exists() or not args.path.is_dir():
        print(f"ERRO: '{args.path}' não é um diretório válido.", file=sys.stderr)
        return 2

    max_bytes = int(args.max_size * 1024 * 1024)
    report = analyze(args.path, max_bytes)

    drift = None
    if args.baseline and args.baseline.exists():
        try:
            baseline_data = json.loads(args.baseline.read_text(encoding="utf-8"))
            drift = compare_baseline(report, baseline_data)
        except (OSError, json.JSONDecodeError) as e:
            print(f"AVISO: baseline inválido ({e}). Ignorando.", file=sys.stderr)

    if args.fail_on == "none" and (report["risks"]["ALTO"] or report["risks"]["CRÍTICO"]):
        print("AVISO: --fail-on none com achados ALTOS/CRÍTICOS: o pipeline vai passar "
              "verde. Em CI prefira --fail-on high ou critical.", file=sys.stderr)

    out_dir = args.out or (args.path / "_audit")
    out_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")

    md_path = out_dir / f"relatorio_{ts}.md"
    json_path = out_dir / f"manifest_{ts}.json"

    if args.format in ("md", "both"):
        md_path.write_text(to_markdown(report, drift), encoding="utf-8")
        print(f"Relatório Markdown: {md_path}")
    if args.format in ("json", "both"):
        json_path.write_text(
            json.dumps(report, indent=2, ensure_ascii=False, default=str),
            encoding="utf-8",
        )
        print(f"Manifesto JSON:    {json_path}")

    # Exit code baseado em severidade
    if args.fail_on != "none":
        threshold = {"high": 3, "critical": 4}[args.fail_on]
        max_sev = max(
            (SEVERITY_ORDER[r] for r, c in report["risks"].items() if c > 0),
            default=0,
        )
        if max_sev >= threshold:
            print(f"Achados >= {args.fail_on.upper()} detectados.", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
