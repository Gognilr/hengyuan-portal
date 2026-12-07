#!/usr/bin/env python3
"""统一参数化回归入口（P11 收拢）。

支持将 Compose 项目名与全部本地端口通过参数或环境变量传入（不写死端口），
按需调度静态检查、连通性冒烟及 P01–P11 各阶段专项验收脚本，并将汇总报告
写入受控证据目录。
"""

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time


REPO_ROOT = Path(__file__).resolve().parent.parent


def find_bash():
    for candidate in (
        os.environ.get("BASH_BIN"),
        "C:/Program Files/Git/bin/bash.exe",
        shutil.which("bash"),
    ):
        if candidate and Path(candidate).exists():
            return candidate
    raise RuntimeError("bash not found; set BASH_BIN or install Git Bash")


def detect_node_path(explicit):
    if explicit:
        return explicit
    if os.environ.get("NODE_PATH"):
        return os.environ["NODE_PATH"]
    tmp = Path(os.environ.get("TEMP", "/tmp"))
    for name in (
        "hengyuan-p10-20261207/browser-runtime/node_modules",
        "hengyuan-p01-20261203/browser-runtime/node_modules",
    ):
        cand = tmp / name
        if (cand / "playwright-core").exists():
            return str(cand)
    return ""


def run_step(name, cmd, env=None, cwd=REPO_ROOT):
    started = time.monotonic()
    print(f"\n=== [{name}] {' '.join(cmd)} ===", flush=True)
    proc = subprocess.run(
        cmd,
        cwd=str(cwd),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        encoding="utf-8",
        errors="replace",
    )
    elapsed = round(time.monotonic() - started, 2)
    if proc.stdout:
        print(proc.stdout[-4000:], flush=True)
    print(f"=== [{name}] exit={proc.returncode} elapsed={elapsed}s ===", flush=True)
    return {
        "name": name,
        "command": cmd,
        "exit_code": proc.returncode,
        "elapsed_s": elapsed,
        "passed": proc.returncode == 0,
        "tail": (proc.stdout or "")[-1500:],
    }


def run_static_checks(env):
    results = []
    # Python 语法检查
    py_files = sorted(
        str(p.relative_to(REPO_ROOT))
        for folder in ("ops", "tests", "migration")
        for p in (REPO_ROOT / folder).glob("*.py")
    )
    results.append(
        run_step("static:py_compile", [sys.executable, "-m", "py_compile", *py_files], env=env)
    )
    # 若容器或本机有 php/composer 则检查；在容器内由 p11 或 docker exec 检查
    php_bin = shutil.which("php")
    if php_bin:
        php_files = sorted(
            str(p.relative_to(REPO_ROOT))
            for folder in ("packages", "ops", "tests")
            for p in (REPO_ROOT / folder).rglob("*.php")
        )
        failed = []
        started = time.monotonic()
        for pf in php_files:
            p = subprocess.run([php_bin, "-l", pf], cwd=str(REPO_ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace")
            if p.returncode != 0:
                failed.append(f"{pf}: {p.stdout.strip()}")
        results.append({
            "name": "static:php_lint_local",
            "command": ["php", "-l", f"({len(php_files)} files)"],
            "exit_code": 0 if not failed else 1,
            "elapsed_s": round(time.monotonic() - started, 2),
            "passed": not failed,
            "tail": "\n".join(failed) if failed else f"All {len(php_files)} PHP files OK",
        })
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", default=os.environ.get("COMPOSE_PROJECT_NAME", ""))
    parser.add_argument("--hytcl-port", type=int, default=int(os.environ.get("HYTCL_PORT", "18951")))
    parser.add_argument("--verify-port", type=int, default=int(os.environ.get("VERIFY_PORT", "18952")))
    parser.add_argument("--hyshjt-port", type=int, default=int(os.environ.get("HYSHJT_PORT", "18953")))
    parser.add_argument("--sdrlxc-port", type=int, default=int(os.environ.get("SDRLXC_PORT", "18954")))
    parser.add_argument("--mailpit-port", type=int, default=int(os.environ.get("MAILPIT_PORT", "18927")))
    parser.add_argument("--new-site-port", type=int, default=int(os.environ.get("NEW_SITE_PORT", "18955")))
    parser.add_argument("--evidence-dir", default="docs/evidence/P11")
    parser.add_argument("--suites", default="static,smoke,p11",
                        help="逗号分隔的套件：static,smoke,p01,p04,p05,p06,p07,p08,p09,p10,p11")
    parser.add_argument("--up", action="store_true", help="运行前通过 ops/up.sh 启动并初始化独立环境")
    parser.add_argument("--down", action="store_true", help="运行结束后清理 Compose 环境（down -v）")
    parser.add_argument("--node-path", default="")
    args = parser.parse_args()

    project = args.project or f"hengyuan-reg-{datetime.now().strftime('%Y%m%d%H%M%S')}"
    evidence_dir = (REPO_ROOT / args.evidence_dir).resolve()
    evidence_dir.mkdir(parents=True, exist_ok=True)
    suites = [s.strip().lower() for s in args.suites.split(",") if s.strip()]

    env = os.environ.copy()
    env.update({
        "COMPOSE_PROJECT_NAME": project,
        "HYTCL_PORT": str(args.hytcl_port),
        "VERIFY_PORT": str(args.verify_port),
        "HYSHJT_PORT": str(args.hyshjt_port),
        "SDRLXC_PORT": str(args.sdrlxc_port),
        "MAILPIT_PORT": str(args.mailpit_port),
        "PYTHONUTF8": "1",
    })
    node_path = detect_node_path(args.node_path)
    if node_path:
        env["NODE_PATH"] = node_path

    bash = find_bash()
    steps = []
    overall_ok = True

    try:
        if "static" in suites:
            for item in run_static_checks(env):
                steps.append(item)
                if not item["passed"]:
                    overall_ok = False

        if args.up:
            up_res = run_step("env:up", [bash, "ops/up.sh"], env=env)
            steps.append(up_res)
            if not up_res["passed"]:
                overall_ok = False
                raise RuntimeError("ops/up.sh failed")

        # 容器内全量 PHP 语法检查与 composer validate（当容器运行时）
        if "static" in suites:
            php_c = f"{project}-php-hytcl-1"
            chk = subprocess.run(["docker", "inspect", php_c], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if chk.returncode == 0:
                lint_cmd = [
                    "docker", "exec", php_c, "sh", "-lc",
                    "set -e; find /srv/packages /srv/ops -name '*.php' -exec php -l {} + >/dev/null; "
                    "echo 'PHP_LINT_OK'; composer --working-dir=/srv/app validate --no-check-publish"
                ]
                res = run_step("static:in_container_php_composer", lint_cmd, env=env)
                steps.append(res)
                if not res["passed"]:
                    overall_ok = False

        if "smoke" in suites:
            res = run_step("smoke:verify", [bash, "ops/verify.sh"], env=env)
            steps.append(res)
            if not res["passed"]:
                overall_ok = False

        suite_commands = {
            "p01": [
                sys.executable, "-u", "tests/p01_isolation.py",
                project, str(evidence_dir / "p01-sub"),
                "--hytcl-port", str(args.hytcl_port),
                "--verify-port", str(args.verify_port),
            ],
            "p04": [
                "node", "tests/p04_import.cjs",
                "--project", project,
                "--hytcl-port", str(args.hytcl_port),
                "--evidence-dir", str(evidence_dir / "p04-sub"),
            ],
            "p05": [
                "node", "tests/p05_leads.cjs",
                "--project", project,
                "--hytcl-port", str(args.hytcl_port),
                "--mailpit-port", str(args.mailpit_port),
                "--evidence-dir", str(evidence_dir / "p05-sub"),
            ],
            "p06": [
                "node", "tests/p06_carbon.cjs",
                "--project", project,
                "--hytcl-port", str(args.hytcl_port),
                "--evidence-dir", str(evidence_dir / "p06-sub"),
            ],
            "p07": [
                "node", "tests/p07_editorial_prices.cjs",
                "--project", project,
                "--hytcl-port", str(args.hytcl_port),
                "--evidence-dir", str(evidence_dir / "p07-sub"),
            ],
            "p08": [
                "node", "tests/p08_multisite_modules.cjs",
                "--project", project,
                "--hytcl-port", str(args.hytcl_port),
                "--verify-port", str(args.verify_port),
                "--hyshjt-port", str(args.hyshjt_port),
                "--sdrlxc-port", str(args.sdrlxc_port),
                "--new-site-port", str(args.new_site_port),
                "--evidence-dir", str(evidence_dir / "p08-sub"),
            ],
            "p09": [
                "node", "tests/p09_panorama_fleet.cjs",
                "--project", project,
                "--hytcl-port", str(args.hytcl_port),
                "--verify-port", str(args.verify_port),
                "--hyshjt-port", str(args.hyshjt_port),
                "--sdrlxc-port", str(args.sdrlxc_port),
                "--evidence-dir", str(evidence_dir / "p09-sub"),
            ],
            "p10": [
                "node", "tests/p10_bilingual_governance.cjs",
                "--project", project,
                "--hytcl-port", str(args.hytcl_port),
                "--evidence-dir", str(evidence_dir / "p10-sub"),
            ],
            "p11": [
                "node", "tests/p11_integration_delivery.cjs",
                "--project", project,
                "--hytcl-port", str(args.hytcl_port),
                "--verify-port", str(args.verify_port),
                "--hyshjt-port", str(args.hyshjt_port),
                "--sdrlxc-port", str(args.sdrlxc_port),
                "--mailpit-port", str(args.mailpit_port),
                "--evidence-dir", str(evidence_dir),
            ],
        }

        for s in suites:
            if s in suite_commands:
                res = run_step(f"suite:{s}", suite_commands[s], env=env)
                steps.append(res)
                if not res["passed"]:
                    overall_ok = False
                    break
    finally:
        if args.down:
            down_res = run_step("env:down", [bash, "ops/down.sh", "-v", "--remove-orphans"], env=env)
            steps.append(down_res)

    summary = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "project": project,
        "ports": {
            "hytcl": args.hytcl_port,
            "verify": args.verify_port,
            "hyshjt": args.hyshjt_port,
            "sdrlxc": args.sdrlxc_port,
            "mailpit": args.mailpit_port,
            "new_site": args.new_site_port,
        },
        "suites": suites,
        "overall_passed": overall_ok,
        "steps": steps,
    }
    out_file = evidence_dir / "regression-summary.json"
    out_file.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nRegression summary written to {out_file} (overall_passed={overall_ok})")
    return 0 if overall_ok else 1


if __name__ == "__main__":
    sys.exit(main())
