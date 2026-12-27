"""Single, explicit final run in a clean disposable Linux checkout, never a deployment."""
from __future__ import annotations

import argparse
import csv
from contextlib import nullcontext
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
HERE = ROOT / "tests/builder"
PLAN = ROOT / "docs/v2/plan/data"
REMEDIATION = ROOT / "docs/v2/remediation"
OLD = "a758c31a80fba4b0ed85766bf29db1068b06bb8c"
MEASURED_BASE = "42986fe4492adc93e0c3675567c6886c4b1fd1cd"
SOURCE_ANCHORS = (
    ".node-version", "package.json", "pnpm-lock.yaml", "tests/g0-portal.test.mjs",
    "scripts/run-g0-tests.mjs", "scripts/init-production.ts", "scripts/init-first-admin.ts",
    "tests/x1/fixture.ts", "tests/x1/browser.py", "tests/x1/dashboard.py",
    "tests/r1/legacy-factory.ts", "tests/r1/restored-probe.ts", "tests/t1/make-pdf.py",
    "scripts/r1/backup_portal.py", "scripts/r1/upgrade_offline.py", "scripts/r1/quarantine_media.py",
    "scripts/r1/migrate-copy.ts", "src/migrations/index.ts",
    "tests/builder/baseline/run.py", "tests/builder/baseline/browser.py",
    "tests/builder/baseline/copy.mjs", "tests/builder/baseline/queries.cjs",
    "tests/builder/final/evidence_contract.py", "tests/builder/final/prefixes.py",
    "tests/builder/final/run.py", "tests/builder/final/studio.py", "tests/builder/final/matrix.py",
    "tests/builder/final/matrix-plans.ts", "tests/builder/industry/plans.ts", "tests/builder/sqlite-fixture.ts",
    "tests/x1/run.sh", "src/portal-runtime.ts", "pnpm-workspace.yaml",
    ".github/workflows/v2-g0.yml", ".github/workflows/v2-r1.yml",
    "docs/v2/plan/QA.md", "docs/v2/plan/data/acceptance.csv", "docs/v2/plan/data/routes.csv",
    "docs/v2/plan/data/api-examples.json", "docs/v2/plan/data/invalid-cases.json",
    "docs/v2/plan/data/site-plan.example.json", "docs/v2/remediation/visual.csv",
    "docs/v2/remediation/acceptance.csv", "docs/v2/remediation/routes.csv",
)
VISUAL_COUNTS = {"TH": 64, "SITE": 72, "MO": 32, "IND": 27, "ADM": 42}
BROWSER_CASES = {
    "qy-studio": (
        *(f"ADM-{i:03}" for i in (1, 2, 3, 4, 13, 14, 15, 16, 29, 30, 33, 34)),
        *(f"SITE-{i:03}" for i in (1, 2, 25, 26, 49, 50)),
        "QY-C-EDIT", "QY-C-RELEASE", "QY-R-EDIT", "QY-R-RELEASE",
    ),
    "qy-matrix": tuple(f"{key}-{i:03}" for key in ("TH", "IND") for i in range(1, VISUAL_COUNTS[key] + 1)),
}
CARDS = tuple(f"e{n:02}.test.ts" for n in range(1, 13))
LEGACY = (
    ("s1", "s1/policy.ts", r"^S1 policy assertions: [1-9]\d* OK$"),
    ("t1-originals", "t1/originals.test.ts", "tap"),
    ("t1-routes", "t1/routes.ts", r"^Single, pending, and comparable approved pricing verified"),
    ("x1-materials", "x1/materials.test.ts", "tap"),
    ("x1-claim", "x1/claim.ts", r"^X1_CLAIM_OK:"),
    ("sitemap", "r1/sitemap.ts", r"^R1_SITEMAP_OK:"),
)

# Only the isolated application steps that open this candidate's Payload database.
# E01 keeps its legacy SQL probe; E12 keeps its historical prefix comparison.
NATIVE_SQLITE_STEPS = frozenset({"g0", "x1-claim", "restore", "x1", "e02", "e05", *BROWSER_CASES})
LEGACY_SQLITE_CONTROLS = {
    "e01": "legacy SQL telemetry and baseline",
    "s1": "legacy development schema-push and role comparison",
    "t1-routes": "legacy development schema-push and routes comparison",
    "sitemap": "legacy development schema-push and sitemap comparison",
    "e12": "legacy migration prefix comparison",
}
NATIVE_FIXTURE_ROOT = "E12_NATIVE_SQLITE_ROOT"
NATIVE_READY = "PORTAL_SQLITE_TRANSPORT_READY"
NATIVE_G0 = "E12_NATIVE_G0_DRIVER_READY"
NATIVE_G0_HTTP = "E12_NATIVE_G0_HTTP_DRIVER_READY"
NATIVE_G0_LEGACY_READ = "E12_NATIVE_G0_LEGACY_READ_DRIVER_READY"
NATIVE_E05_INIT = "E12_NATIVE_E05_INIT_DRIVER_READY"
NATIVE_X1 = "E12_NATIVE_X1_HTTP_DRIVER_READY"
NATIVE_R1 = {
    "modernRestoredProbe": True, "modernFreshInit": True,
    "historicalFactory": False, "historicalRollback": False,
}


@dataclass(frozen=True)
class Step:
    name: str
    argv: tuple[str, ...]
    proof: str
    development: bool = False


def steps(store_dir=None):
    install = ("--store-dir", str(store_dir)) if store_dir is not None else ()
    yield Step("install", ("pnpm", "install", "--frozen-lockfile", "--offline", *install), "install")
    yield Step("g0", ("pnpm", "test:g0"), "tap")
    # T01-2/3/5 inherit the current successful G0 build, not the later X1
    # build tied to its separate demo server and public environment.
    yield Step("e01", ("node", "--import", "tsx", "--test", "--test-reporter=tap",
                       "tests/builder/e01.test.ts"), "e01")
    for name, filename, marker in LEGACY:
        flags = ("--test", "--test-reporter=tap") if marker == "tap" else ()
        yield Step(name, ("node", "--import", "tsx", *flags, "tests/" + filename), marker, True)
    yield Step("backup", ("python", "tests/r1/test_backup_portal.py"), "backup")
    yield Step("restore", ("python", "tests/r1/restore_drill.py"), "restore")
    yield Step("x1", ("bash", "tests/x1/run.sh"), "x1")
    for file in CARDS[1:]:
        yield Step(file[:3], ("node", "--import", "tsx", "--test", "--test-reporter=tap",
                              "tests/builder/" + file), file[:3] if file[:3] in ("e03", "e05", "e12") else "tap")
    # First-wave contracts do not all have a numbered card entry.
    extra = sorted(p.relative_to(ROOT).as_posix() for p in HERE.glob("*.test.*")
                   if p.name not in CARDS and p.suffix in {".ts", ".tsx", ".js", ".mjs"})
    for n, path in enumerate(extra, 1):
        yield Step(f"contract-{n:02}", ("node", "--import", "tsx", "--test",
                                       "--test-reporter=tap", path), "tap")
    # Reuse the X1 build, with a new database, media root and login per suite.
    for group in BROWSER_CASES:
        yield Step(group, ("python", "-B", "tests/builder/final/browser_cases.py", group), group)


def read_plan(filename, key, expected, directory=PLAN):
    with (directory / filename).open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    if len(rows) != len(expected) or {r[key] for r in rows} != expected:
        raise ValueError(f"unreviewed denominator: {filename}")
    return rows


def visual_rows():
    ids = {f"{group}-{i:03}" for group, count in VISUAL_COUNTS.items() for i in range(1, count + 1)}
    rows = read_plan("visual.csv", "画面编号", ids, REMEDIATION)
    columns = ("站点或主题", "页面或结构", "语言", "宽度")
    for group, count in VISUAL_COUNTS.items():
        keys = {tuple(r[c] for c in columns) for r in rows if r["画面编号"].startswith(group + "-")}
        if len(keys) != count or any(not all(key) for key in keys):
            raise ValueError("duplicate or incomplete visual state: " + group)
    return rows


def fixture_index(filename, key, prefix, count):
    samples = json.loads((PLAN / filename).read_text(encoding="utf-8-sig"))["cases"]
    ids = [row[key] for row in samples]
    if ids != [f"{prefix}{i:02}" for i in range(1, count + 1)]:
        raise ValueError("missing or reordered input: " + filename)
    return [{"id": item, "status": "pending"} for item in ids]


def ledger(sha):
    cases = read_plan("acceptance.csv", "用例", {f"T{i:02}-{j}" for i in range(1, 13) for j in range(1, 6)})
    routes = read_plan("routes.csv", "编号", {f"{s}{i:02}" for s, n in
                                             (("G", 18), ("C", 23), ("R", 18)) for i in range(1, n + 1)})
    read_plan("acceptance.csv", "用例", {r["用例"] for r in cases}, REMEDIATION)
    read_plan("routes.csv", "编号", {r["编号"] for r in routes}, REMEDIATION)
    return {"candidate": sha, "cases": [{"id": r["用例"], "required": r["必须证据"], "status": "pending"}
                                       for r in cases],
            "routes": [{"id": r["编号"], "path": r["拟建路径"], "status": "pending"} for r in routes],
            "additionalActualRoutes": None,
            "minimumStates": {"theme": 64, "sites": 72, "motion": 32, "industry": 27, "studio": 42},
            "visual": [{"id": r["画面编号"], "subject": r["站点或主题"], "scene": r["页面或结构"],
                        "locale": r["语言"], "width": int(r["宽度"]), "status": "pending",
                        "source": next((group for group, ids in BROWSER_CASES.items()
                                        if r["画面编号"] in ids), None)} for r in visual_rows()],
            "api": fixture_index("api-examples.json", "caseId", "API-", 12),
            "negative": fixture_index("invalid-cases.json", "id", "N", 17),
            "pending": ["browser-matrix", "performance", "authorizations", "new-write-reconciliation",
                        "version-recovery", "human-review", "physical-devices", "independent-signoff"]}


def required_tap(rule, log):
    if rule == "e01":
        names = ["E1 " + label for label in ("before", "T01-1", "T01-2", "T01-3", "T01-4", "T01-5", "after")]
    elif rule == "e03":
        names = [f"T03-1 SSR · {starter}/{lang} on each of four themes"
                 for starter in ("blank", "brand", "catalog", "services") for lang in ("zh", "en")]
    elif rule == "e05":
        names = [
            "E5 fixtures are independent three-page plans; no inherited identity or intake",
            "T05-1..4 API-backed three-industry isolation in an initially empty migrated database",
            "RC-22 D1-D original site plans preserve the three starter, theme and module combinations",
        ]
        if len(re.findall(r"^(?:# )?RC22_ORIGINAL_INDUSTRIES_OK$", log, re.M)) != 1:
            return False
        try:
            records = [json.loads(line) for line in re.findall(
                r'^(?:# )?SQLITE_FIXTURE (\{.*"stage":"rc22-original".*\})$', log, re.M)]
        except ValueError:
            return False
        if records != [
            {"stage": "rc22-original", "industry": industry, "theme": theme, "modules": modules, "ok": True}
            for industry, theme, modules in (
                ("X-A", "editorial-gallery", []),
                ("X-B", "industrial-blue-dark", ["products", "downloads", "selfService"]),
                ("X-C", "modern-chemical", []))
        ]:
            return False
    elif rule == "e12":
        names = ["E12 recorder rejects missing or skipped evidence and keeps human statuses pending",
                 "E12 migration boundaries preserve the prior claim and identify unreconciled writes"]
    else:
        return True
    passed = re.findall(r"^ok \d+ - (.+)$", log, re.M)
    return all(passed.count(name) == 1 for name in names)


def browser_proof(group, log, folder):
    try:
        sha = json.loads((folder.parent / "x1.json").read_text())["candidate"]
        book = json.loads((folder / "index.json").read_text())
        build = (ROOT / ".next/BUILD_ID").read_text().strip()
        ids = BROWSER_CASES[group]
        if (not re.fullmatch("[a-f0-9]{40}", sha) or book["candidate"] != sha
                or not build or book["build"] != build or not book["chromium"]
                or book["suite"] != group or book["status"] != "captured" or book["failure"] is not None
                or book["initialization"] != {"init-production": 0, "init-first-admin": 0}
                or book["actor"] != {"role": "super_admin", "sites": 0, "anonymousStudio": 401}
                or book["current"] is not None or book["pageErrors"] != []
                or book["serverExit"] not in (0, -signal.SIGTERM)
                or set(book["cases"]) != set(ids) or not book["actions"]
                or log.splitlines().count(f"RC22_CAPTURED {group} {len(ids)}") != 1):
            return False
        planned = {r["画面编号"]: r for r in visual_rows()}
        for item in ids:
            row = book["cases"][item]
            png = folder / (item + ".png")
            if (row["status"] != "captured" or row["file"] != png.name or png.is_symlink()
                    or not row["route"].startswith("/") or not re.fullmatch("[a-f0-9]{64}", row["contentSha256"])):
                return False
            data = png.read_bytes()
            if (not data.startswith(b"\x89PNG\r\n\x1a\n") or hashlib.sha256(data).hexdigest() != row["sha256"]
                    or int.from_bytes(data[16:20]) != row["width"] or int.from_bytes(data[20:24]) != row["height"]):
                return False
            if item in planned and (row["width"] != int(planned[item]["宽度"]) or
                                    row["locale"] != planned[item]["语言"]):
                return False
            if item.startswith(("TH-", "SITE-", "IND-")):
                spec = planned[item]
                if not row["route"].startswith("/sites/"):
                    return False
                if not (spec["站点或主题"] == "X-B" and spec["页面或结构"] == "任务详情"):
                    if not re.fullmatch("[a-f0-9]{64}", row["publicVersion"]) or not row["pageId"].isdecimal():
                        return False
                if item.startswith("TH-") and row["theme"] != spec["站点或主题"]:
                    return False
                if item.startswith("IND-") and row["theme"] != {
                    "X-A": "editorial-gallery", "X-B": "industrial-blue-dark", "X-C": "modern-chemical",
                }[spec["站点或主题"]]:
                    return False
        return True
    except (OSError, KeyError, TypeError, ValueError, AttributeError):
        return False


def valid_proof(rule, log, artifacts):
    if rule == "install":
        return (ROOT / "node_modules/next/dist/bin/next").is_file()
    if rule in BROWSER_CASES:
        return browser_proof(rule, log, artifacts)
    if rule in ("tap", "e01", "e03", "e05", "e12"):
        counts = {}
        for key in ("tests", "pass", "fail", "cancelled", "skipped", "todo"):
            values = re.findall(rf"^# {key} (\d+)\s*$", log, re.M)
            if len(values) != 1:
                return False
            counts[key] = int(values[0])
        return (counts["tests"] == counts["pass"] > 0 and
                not any(counts[k] for k in ("fail", "cancelled", "skipped", "todo")) and
                required_tap(rule, log))
    if rule == "backup":
        return bool(re.search(r"^Ran [1-9]\d* tests? in .+\n\nOK\s*\Z", log, re.M))
    if rule == "restore":
        try:
            receipt = json.loads(log)
            return (receipt["gate"] == "R1_SYNTHETIC_TWO_SITE_RESTORE" and receipt["source_sha"] == OLD
                    and receipt["upgrade"]["rows_checked"] > 0
                    and receipt["quarantine"]["quarantined_originals"] == 2
                    and receipt["rollback_app_seconds"] >= 0)
        except (KeyError, TypeError, ValueError):
            return False
    if rule == "x1":
        if "PASS first actual operator owns persisted claim" not in log:
            return False
        for key in ("en-1440-100", "zh-390-100", "en-390-200", "zh-390-200"):
            try:
                proof = json.loads((artifacts / f"x1-browser-{key}.json").read_text())
                marker = key.replace("-", "/") + ": SSR language,"
                if not isinstance(proof, dict) or not any(k.startswith(marker) and v is True
                                                          for k, v in proof.items()):
                    return False
            except (OSError, ValueError):
                return False
        return True
    return re.search(rule, log, re.M) is not None


def clean_env():
    env = {k: os.environ[k] for k in ("PATH", "HOME", "PLAYWRIGHT_BROWSERS_PATH", "PNPM_HOME",
                                     "VIRTUAL_ENV", "LANG") if k in os.environ}
    return {**env, "TZ": "UTC", "PYTHONDONTWRITEBYTECODE": "1", "PYTHONUTF8": "1",
            "NEXT_TELEMETRY_DISABLED": "1", "CI": "true", "GIT_NO_LAZY_FETCH": "1",
            "GIT_TERMINAL_PROMPT": "0", "COREPACK_ENABLE_NETWORK": "0", "NO_COLOR": "1"}


def capture(*args):
    return subprocess.check_output(args, cwd=ROOT, env=clean_env(), text=True, timeout=45).strip()


def candidate(sha):
    if (not re.fullmatch("[a-f0-9]{40}", sha) or capture("git", "rev-parse", "HEAD") != sha or
            capture("git", "status", "--porcelain", "--untracked-files=all") or
            any(p.name != ".env.example" for p in ROOT.glob(".env*"))):
        raise ValueError("candidate changed, invalid SHA, dirty checkout or dotenv present")


def preflight(sha):
    candidate(sha)
    if not sys.platform.startswith("linux") or ROOT != Path.cwd().resolve():
        raise ValueError("use a disposable Linux checkout at the repository root")
    if any((ROOT / p).exists() or (ROOT / p).is_symlink()
           for p in (".next", "node_modules", "media", ".demo", "data")):
        raise ValueError("fresh checkout required; do not reuse generated files or local data")
    if any(k.startswith(("PORTAL_", "PAYLOAD_", "NEXT_PUBLIC_", "X1_")) or
           k in ("NODE_OPTIONS", "NODE_ENV", "DATABASE_URI", "PYTHONOPTIMIZE") for k in os.environ):
        raise ValueError("start a new shell without application settings")
    for revision in (OLD, MEASURED_BASE):
        capture("git", "cat-file", "-e", revision + "^{commit}")
    for entry in ("src/payload.config.ts", "package.json", "tsconfig.json"):
        capture("git", "cat-file", "-e", OLD + ":" + entry)
    versions = {k: capture(k, "--version") for k in ("python", "node", "pnpm")}
    if (versions["node"] != "v24.22.3" or versions["pnpm"] != "11.25.0" or
            capture("python", "-c", "import sys;print(sys.version_info >= (3,12) and __debug__)") != "True"):
        raise ValueError("reference Python, Node and pnpm required")
    for package, requirement in (("playwright", "1.62.0"), ("reportlab", "4.4.9")):
        actual = capture("python", "-c",
                         "import sys; from importlib.metadata import version; print(version(sys.argv[1]))", package)
        if actual != requirement:
            raise ValueError(f"reference {package} {requirement} required")
        versions[package] = actual
    for program in ("pdftotext", "bash"):
        if not shutil.which(program, path=clean_env().get("PATH", "")):
            raise ValueError("reference tool missing: " + program)
    if not Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf").is_file():
        raise ValueError("reference DejaVuSans.ttf missing")
    missing = [file for file in CARDS if not (HERE / file).is_file()]
    if missing:
        raise ValueError("missing gate(s): " + ", ".join(missing))
    return versions


def source_manifest(sha, plan):
    files = set(SOURCE_ANCHORS)
    files.update(p.relative_to(ROOT).as_posix() for p in (HERE / "final").glob("*.ts"))
    for step in plan:
        args = (arg for arg in step.argv if arg.startswith(("tests/", "scripts/")))
        files.update(args)
    saved = {}
    for filename in sorted(files):
        p = ROOT / filename
        if not p.is_file() or p.is_symlink() or not p.resolve().is_relative_to(ROOT):
            raise ValueError("missing in-tree source: " + filename)
        blob = capture("git", "rev-parse", "--verify", sha + ":" + filename)
        if blob != capture("git", "hash-object", "--", filename):
            raise ValueError("working source differs from frozen blob: " + filename)
        saved[filename] = {"gitBlob": blob, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
    return {"candidate": sha, "tree": capture("git", "rev-parse", sha + "^{tree}"),
            "sources": saved, "historicalInputs": [OLD, MEASURED_BASE],
            "order": [{"step": s.name, "argv": list(s.argv), "proof": s.proof} for s in plan],
            "browser": {"groups": {k: list(v) for k, v in BROWSER_CASES.items()},
                        "profile": "demo", "PORTAL_BUILDER_V1": "1", "actor": "synthetic-first-admin",
                        "visitor": "separate-anonymous-context", "build": "x1"}}


def checked_store(raw):
    if raw is None:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("prepared pnpm store must use an absolute local directory")
    directory = path.resolve(strict=True)
    if not directory.is_dir() or directory.is_relative_to(ROOT) or directory == Path("/"):
        raise ValueError("prepared pnpm store must be an existing directory outside the candidate")
    return directory


def now():
    return datetime.now(timezone.utc).isoformat()


def record(path, value):
    with path.open("x", encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
    if json.loads(path.read_text(encoding="utf-8")) != value:
        raise ValueError("evidence readback mismatch")


def native_transport_for(step, root):
    if step.name not in NATIVE_SQLITE_STEPS:
        return {}
    if step.name == "e05":
        # The fixture rejects inherited PORTAL_* and constructs its own complete
        # production-profile configuration for a private synthetic database.
        return {"TMPDIR": str(root), NATIVE_FIXTURE_ROOT: str(root)}
    return {"TMPDIR": str(root), "PORTAL_SQLITE_TRANSPORT": "node",
            "PORTAL_NODE_SQLITE_ROOT": str(root)}


def native_transport_seen(step, log):
    # Parse only fixed tokens emitted from the actual adapter's open receipt.
    # Never forward child output or a configuration assignment as proof.
    if step.name == "restore":
        try:
            witness = json.loads(log)["sqliteTransportWitness"]
            return (isinstance(witness, dict) and witness.keys() == NATIVE_R1.keys()
                    and all(witness[key] is value for key, value in NATIVE_R1.items()))
        except (KeyError, TypeError, ValueError):
            return False
    if step.name == "g0":
        return all(token in log for token in (NATIVE_G0, NATIVE_G0_HTTP, NATIVE_G0_LEGACY_READ))
    if step.name == "x1":
        return NATIVE_X1 in log and NATIVE_READY in log
    if step.name in BROWSER_CASES:
        return log.splitlines().count("RC22_NATIVE_INIT_AND_HTTP_READY") == 1
    if step.name == "e05":
        return NATIVE_E05_INIT in log and NATIVE_READY in log
    return NATIVE_READY in log


def execute(step, sha, output, native_root=None):
    env = clean_env()
    if native_root is not None:
        env.update(native_transport_for(step, native_root))
    if step.development:
        env.update(NODE_ENV="test", PORTAL_PROFILE="development")
    if step.name == "x1":
        env.update(X1_SCREENSHOTS="1", X1_ARTIFACTS=str(output / "x1"))
    if step.name in BROWSER_CASES:
        env.update(E12_BROWSER_OUTPUT=str(output), E12_BROWSER_SHA=sha)
    started = now()
    exit_code, reason = None, None
    path = output / f"{step.name}.log"
    with path.open("xb") as log:
        try:
            proc = subprocess.Popen(step.argv, cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT,
                                    stdin=subprocess.DEVNULL, start_new_session=True)
            try:
                exit_code = proc.wait(timeout=2700)
            except BaseException as err:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                proc.wait()
                if not isinstance(err, subprocess.TimeoutExpired):
                    raise
                reason = "timeout"
        except OSError as err:
            reason = type(err).__name__
    raw = path.read_bytes()
    log_text = raw.decode(errors="replace")
    artifacts = output / (step.name if step.name in BROWSER_CASES else "x1")
    if exit_code == 0 and (not raw.strip() or not valid_proof(step.proof, log_text, artifacts)):
        reason = "missing, empty, skipped or inconsistent evidence"
    transport = None
    if native_root is not None:
        if step.name in NATIVE_SQLITE_STEPS:
            opened = native_transport_seen(step, log_text)
            transport = {"scope": "current application and separate legacy recovery" if step.name == "restore"
                         else "current isolated application",
                         "nodeSqliteOpenObserved": opened}
            if exit_code == 0 and not opened and not reason:
                reason = "missing native SQLite open evidence"
        elif step.name in LEGACY_SQLITE_CONTROLS:
            transport = {"scope": LEGACY_SQLITE_CONTROLS[step.name]}
        else:
            transport = {"scope": "no native adapter claim"}
    if exit_code is not None:
        rc = output / f"{step.name}.exit"
        with rc.open("x") as f:
            f.write(str(exit_code) + "\n")
        if int(rc.read_text()) != exit_code:
            raise ValueError("exit readback mismatch")
    state = "blocked" if reason else ("passed" if exit_code == 0 else "failed")
    result = dict(candidate=sha, step=step.name, argv=list(step.argv), started=started, ended=now(),
                  exit=exit_code, status=state, reason=reason, log=path.name,
                  sha256=hashlib.sha256(raw).hexdigest())
    if step.name in ("g0", "x1") and state == "passed":
        result["build"] = (ROOT / ".next/BUILD_ID").read_text().strip()
        if not result["build"]:
            raise ValueError("missing build identity: " + step.name)
    if step.name in BROWSER_CASES and (artifacts / "index.json").is_file():
        result["index"] = str((artifacts / "index.json").relative_to(output))
        result["indexSha256"] = hashlib.sha256((artifacts / "index.json").read_bytes()).hexdigest()
    if transport is not None:
        result["sqliteTransport"] = transport
    record(output / f"{step.name}.json", result)
    return state


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-frozen", metavar="FULL_COMMIT_SHA", required=True)
    parser.add_argument("--pnpm-store-dir", metavar="ABSOLUTE_CACHE",
                        help="existing isolated offline cache outside the checkout; omit for pnpm default")
    parser.add_argument("--native-sqlite", action="store_true",
                        help="use Node SQLite only for current synthetic application steps in a fresh private root")
    options = parser.parse_args()
    sha = options.run_frozen
    os.umask(0o077)
    out = Path(tempfile.mkdtemp(prefix="hy-e12-", dir="/tmp")).resolve()
    if out.is_relative_to(ROOT):
        raise ValueError("external evidence directory required")
    print("Private E12 evidence:", out, flush=True)
    plan = list(steps())
    receipt = {"candidate": sha, "started": now(), "automated": "blocked",
               "acceptance": "pending-independent-review", "steps": {s.name: "not-run" for s in plan}}
    try:
        record(out / "manual.json", ledger(sha))
        receipt["versions"] = preflight(sha)
        if options.native_sqlite and (NATIVE_FIXTURE_ROOT in os.environ or "TMPDIR" in os.environ):
            raise ValueError("native SQLite accepts no inherited isolation paths")
        plan = list(steps(checked_store(options.pnpm_store_dir)))
        manifest = source_manifest(sha, plan)
        record(out / "sources.json", manifest)
        receipt["tree"] = manifest["tree"]
        scope = (tempfile.TemporaryDirectory(prefix="hy-e12-sqlite-", dir="/tmp")
                 if options.native_sqlite else nullcontext(None))
        with scope as tmp:
            native_root = Path(tmp) if tmp is not None else None
            if native_root is not None:
                info = native_root.stat()
                if (native_root.parent != Path("/tmp") or native_root.resolve(strict=True) != native_root
                        or info.st_uid != os.getuid() or info.st_mode & 0o777 != 0o700):
                    raise ValueError("invalid private native SQLite root")
                receipt["sqliteTransport"] = {
                    "mode": "explicit-isolated-native-with-legacy-controls",
                    "nodeApplicationSteps": [s.name for s in plan if s.name in NATIVE_SQLITE_STEPS],
                    "legacyControls": LEGACY_SQLITE_CONTROLS,
                }
            for step in plan:
                candidate(sha)
                state = execute(step, sha, out, native_root)
                receipt["steps"][step.name] = state
                candidate(sha)
                if state != "passed":
                    receipt["automated"] = state
                    break
            else:
                receipt["automated"] = "passed"
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        receipt["blocker"] = str(error)
    finally:
        receipt["ended"] = now()
        record(out / "summary.json", receipt)
    return 0 if receipt["automated"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
