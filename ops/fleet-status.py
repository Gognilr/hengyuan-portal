#!/usr/bin/env python3
"""Read-only multi-site fleet status inspector (P09 / T06b / V12).

Summarizes container health, image digests, app/plugin/theme versions, enabled
modules, HTTP health probes, and latest backup verification results for
hytcl / hyshjt / sdrlxc (or any specified sites) without writing to any site.
"""

import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request


DEFAULT_SITES = ("hytcl", "hyshjt", "sdrlxc")
DEFAULT_INTERNAL_PORTS = {
    "hytcl": 8081,
    "verify": 8082,
    "hyshjt": 8083,
    "sdrlxc": 8084,
}
BACKUP_ARTIFACTS = ("db.sql", "public.tar.gz", "private.tar.gz", "manifest.json")


def run_docker(*args):
    proc = subprocess.run(
        ("docker", *args),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        encoding="utf-8",
        errors="replace",
    )
    return proc.returncode, proc.stdout.strip(), proc.stderr.strip()


def inspect_service(project, service_name):
    rc, out, _ = run_docker(
        "ps",
        "-a",
        "-q",
        "--filter",
        f"label=com.docker.compose.project={project}",
        "--filter",
        f"label=com.docker.compose.service={service_name}",
        "--filter",
        "label=com.docker.compose.oneoff=False",
    )
    if rc != 0 or not out:
        return None
    cid = out.splitlines()[0].strip()
    rc2, out2, _ = run_docker("container", "inspect", cid)
    if rc2 != 0 or not out2:
        return None
    data = json.loads(out2)
    return data[0] if data else None


def resolve_port(site, explicit_ports, nginx_container):
    if site in explicit_ports:
        return explicit_ports[site]
    env_key = f"{site.upper()}_PORT"
    if os.environ.get(env_key, "").isdigit():
        return int(os.environ[env_key])
    internal_port = DEFAULT_INTERNAL_PORTS.get(site)
    if nginx_container and internal_port:
        bindings = (
            nginx_container.get("NetworkSettings", {})
            .get("Ports", {})
            .get(f"{internal_port}/tcp")
        )
        if bindings and bindings[0].get("HostPort", "").isdigit():
            return int(bindings[0]["HostPort"])
    return internal_port or 8081


def wp_readonly(container_id, *wp_args):
    rc, out, err = run_docker(
        "exec", "--user", "www-data", container_id, "wp", *wp_args
    )
    return rc == 0, out, err


def probe_http(url, timeout):
    start = time.monotonic()
    req = urllib.request.Request(
        url,
        method="GET",
        headers={"User-Agent": "hengyuan-fleet-status/1.0 (read-only)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.status
            resp.read(256)
            ms = round((time.monotonic() - start) * 1000, 1)
            return {"url": url, "status": status, "ok": 200 <= status < 400, "latency_ms": ms}
    except urllib.error.HTTPError as exc:
        ms = round((time.monotonic() - start) * 1000, 1)
        return {"url": url, "status": exc.code, "ok": False, "latency_ms": ms, "error": str(exc.reason)}
    except Exception as exc:
        ms = round((time.monotonic() - start) * 1000, 1)
        return {"url": url, "status": 0, "ok": False, "latency_ms": ms, "error": str(exc)}


def sha256_file(path):
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def verify_backup_bundle(bundle_dir):
    sums_path = bundle_dir / "SHA256SUMS"
    if not sums_path.is_file():
        return False, "missing SHA256SUMS"
    lines = sums_path.read_text(encoding="ascii", errors="replace").splitlines()
    if len(lines) != len(BACKUP_ARTIFACTS):
        return False, "unexpected SHA256SUMS line count"
    for name, line in zip(BACKUP_ARTIFACTS, lines):
        target = bundle_dir / name
        if not target.is_file():
            return False, f"missing artifact {name}"
        if line != f"{sha256_file(target)}  {name}":
            return False, f"SHA-256 mismatch for {name}"
    dump_path = bundle_dir / "db.sql"
    with dump_path.open("rb") as fh:
        head = fh.read(4096)
        fh.seek(max(dump_path.stat().st_size - 4096, 0))
        tail = fh.read()
    if b"-- MariaDB dump" not in head or b"-- Dump completed on " not in tail:
        return False, "incomplete MariaDB dump"
    for arc_name in ("public.tar.gz", "private.tar.gz"):
        arc_path = bundle_dir / arc_name
        try:
            with gzip.open(arc_path, "rb") as gz:
                with tarfile.open(fileobj=gz, mode="r|") as tf:
                    for _ in tf:
                        pass
        except Exception as exc:
            return False, f"corrupt {arc_name}: {exc}"
    return True, "ok"


def latest_backup_summary(site, backup_dir, project):
    root = Path(backup_dir)
    if not root.is_dir():
        return {"status": "missing", "completed_at": None, "bundle": None, "verified": False}
    candidates = []
    for child in root.iterdir():
        if not child.is_dir():
            continue
        manifest_file = child / "manifest.json"
        if not manifest_file.is_file():
            continue
        try:
            manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
        except Exception:
            continue
        if manifest.get("site") != site:
            continue
        same_project = 1 if (project and manifest.get("project") == project) else 0
        completed = str(manifest.get("completed_at") or "")
        candidates.append((same_project, completed, child, manifest))
    if not candidates:
        return {"status": "missing", "completed_at": None, "bundle": None, "verified": False}
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    _, completed, bundle_dir, manifest = candidates[0]
    ok, reason = verify_backup_bundle(bundle_dir)
    return {
        "status": "valid" if ok else "invalid",
        "verified": ok,
        "detail": reason,
        "completed_at": completed,
        "project": manifest.get("project"),
        "bundle": str(bundle_dir),
    }


def short_digest(digest):
    if not digest:
        return "-"
    raw = digest.split(":", 1)[-1]
    return f"sha256:{raw[:12]}"


def inspect_site(project, site, port, backup_dir, timeout):
    php = inspect_service(project, f"php-{site}")
    state = php.get("State", {}) if php else {}
    running = bool(state.get("Running"))
    container_status = state.get("Status", "missing") if php else "missing"
    image_ref = php.get("Config", {}).get("Image", "") if php else ""
    image_id = php.get("Image", "") if php else ""
    manifest_digest = (
        php.get("ImageManifestDescriptor", {}).get("digest", "") if php else ""
    )

    wp_version = None
    plugin_version = None
    theme_version = None
    modules_enabled = []

    if running and php:
        cid = php["Id"]
        ok, out, _ = wp_readonly(cid, "core", "version")
        if ok:
            wp_version = out.splitlines()[-1].strip()
        ok, out, _ = wp_readonly(cid, "plugin", "get", "group-core", "--field=version")
        if ok:
            plugin_version = out.splitlines()[-1].strip()
        ok, out, _ = wp_readonly(cid, "theme", "get", "group-theme", "--field=version")
        if ok:
            theme_version = out.splitlines()[-1].strip()
        ok, out, _ = wp_readonly(cid, "option", "get", "group_enabled_modules", "--format=json")
        if ok and out:
            try:
                parsed = json.loads(out)
                if isinstance(parsed, list):
                    modules_enabled = [str(m) for m in parsed]
            except Exception:
                pass

    origin = f"http://127.0.0.1:{port}"
    http_home = probe_http(f"{origin}/", timeout)
    http_login = probe_http(f"{origin}/wp/wp-login.php", timeout)
    backup = latest_backup_summary(site, backup_dir, project)

    return {
        "site": site,
        "origin": origin,
        "port": port,
        "container": {
            "service": f"php-{site}",
            "name": (php.get("Name", "").lstrip("/") if php else None),
            "status": container_status,
            "running": running,
        },
        "image": {
            "reference": image_ref,
            "id": image_id,
            "manifest_digest": manifest_digest,
        },
        "versions": {
            "wordpress": wp_version,
            "group_core": plugin_version,
            "group_theme": theme_version,
        },
        "modules_enabled": modules_enabled,
        "http": {
            "home": http_home,
            "login": http_login,
            "healthy": bool(http_home["ok"] and http_login["ok"]),
        },
        "backup": backup,
    }


def format_table(report):
    headers = ("SITE", "PORT", "CONTAINER", "HTTP(HOME/LOGIN)", "APP_VER", "IMAGE_ID", "MODULES", "BACKUP")
    rows = []
    for item in report["sites"]:
        http_cell = f"{item['http']['home']['status']}/{item['http']['login']['status']}"
        app_ver = f"wp {item['versions']['wordpress'] or '-'} / core {item['versions']['group_core'] or '-'}"
        img_cell = short_digest(item["image"]["id"])
        mods = item["modules_enabled"]
        mod_cell = f"{len(mods)} ({'M13' if 'M13' in mods else 'no-M13'})"
        bk = item["backup"]
        if bk["status"] == "missing":
            bk_cell = "missing"
        else:
            ts = (bk.get("completed_at") or "")[:19].replace("T", " ")
            bk_cell = f"{bk['status']} @ {ts}"
        rows.append((
            item["site"],
            str(item["port"]),
            item["container"]["status"],
            http_cell,
            app_ver,
            img_cell,
            mod_cell,
            bk_cell,
        ))
    widths = [max(len(headers[i]), *(len(r[i]) for r in rows)) for i in range(len(headers))]
    sep = "  "
    lines = [
        f"Project: {report['project']} | Checked: {report['checked_at']} | Mode: read-only",
        sep.join(headers[i].ljust(widths[i]) for i in range(len(headers))),
        sep.join("-" * widths[i] for i in range(len(headers))),
    ]
    for r in rows:
        lines.append(sep.join(r[i].ljust(widths[i]) for i in range(len(headers))))
    return "\n".join(lines)


def parse_port_overrides(raw_ports):
    mapping = {}
    for entry in raw_ports or []:
        if "=" not in entry:
            raise ValueError(f"invalid --port value {entry!r}, expected site=port")
        site, val = entry.split("=", 1)
        if not val.isdigit():
            raise ValueError(f"invalid port number in {entry!r}")
        mapping[site.strip()] = int(val)
    return mapping


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", default=os.environ.get("COMPOSE_PROJECT_NAME", "deploy"))
    parser.add_argument("--sites", default=",".join(DEFAULT_SITES))
    parser.add_argument("--port", action="append", default=[], help="Override port as site=port (repeatable)")
    parser.add_argument(
        "--backup-dir",
        type=Path,
        default=Path(tempfile.gettempdir()) / "hengyuan-backups",
        help="Directory storing site-backup.py bundles",
    )
    parser.add_argument("--timeout", type=float, default=5.0)
    parser.add_argument("--json", action="store_true", help="Print JSON report to stdout")
    parser.add_argument("--json-out", type=Path, help="Write JSON report to file")
    parser.add_argument("--require-backups", action="store_true", help="Exit non-zero if any site lacks a valid backup")
    args = parser.parse_args()

    try:
        port_overrides = parse_port_overrides(args.port)
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    sites = [s.strip() for s in args.sites.split(",") if s.strip()]
    nginx = inspect_service(args.project, "nginx")
    db = inspect_service(args.project, "mariadb")

    site_reports = []
    for site in sites:
        port = resolve_port(site, port_overrides, nginx)
        site_reports.append(inspect_site(args.project, site, port, args.backup_dir, args.timeout))

    report = {
        "mode": "read-only",
        "project": args.project,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "backup_dir": str(args.backup_dir.resolve()),
        "shared_services": {
            "nginx": {
                "status": nginx.get("State", {}).get("Status", "missing") if nginx else "missing",
                "image_id": nginx.get("Image", "") if nginx else "",
            },
            "mariadb": {
                "status": db.get("State", {}).get("Status", "missing") if db else "missing",
                "image_id": db.get("Image", "") if db else "",
            },
        },
        "sites": site_reports,
    }

    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        print(format_table(report))

    all_ok = all(
        item["container"]["running"]
        and item["http"]["healthy"]
        and item["backup"]["status"] != "invalid"
        and (not args.require_backups or item["backup"]["status"] == "valid")
        for item in site_reports
    )
    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
