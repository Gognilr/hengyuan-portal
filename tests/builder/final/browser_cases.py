"""RC-22 browser entry, invoked serially by the frozen Linux runner."""
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import traceback
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from run import BROWSER_CASES, NATIVE_READY, ROOT, candidate, clean_env, now, record, visual_rows


def require(ok, message):
    if not ok:
        raise AssertionError(message)


def private(path):
    return (path.is_dir() and path.resolve() == path and path.stat().st_uid == os.getuid()
            and path.stat().st_mode & 0o777 == 0o700 and not path.is_relative_to(ROOT))


@contextmanager
def serve(work, password, book):
    # Only the existing, local bootstrap tools see the production profile. The
    # resulting synthetic file is served on a loopback-only demo instance.
    db = work / "hengyuan-demo.sqlite"
    require(private(work) and not any(work.iterdir()), "fresh private root required")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    env = dict(clean_env(), NODE_ENV="production", PORTAL_PROFILE="production",
               PORTAL_BUILDER_V1="1", DATABASE_URI="file:" + str(db), PAYLOAD_SECRET=secrets.token_hex(40),
               PORTAL_MEDIA_DIR=str(work / "media"), NEXT_PUBLIC_APP_URL=base)
    native = "PORTAL_SQLITE_TRANSPORT" in os.environ
    if native:
        require(os.environ["PORTAL_SQLITE_TRANSPORT"] == "node" and
                os.environ["PORTAL_NODE_SQLITE_ROOT"] == str(work.parent), "native fixture root mismatch")
        env.update(PORTAL_SQLITE_TRANSPORT="node", PORTAL_NODE_SQLITE_ROOT=str(work.parent),
                   TMPDIR=str(work.parent))
    admin = {"email": "founder@example.invalid", "password": password, "displayName": "隔离验收管理员"}
    for script, marker, data in (("init-production", "PORTAL_INIT_COMPLETE", ""),
                                 ("init-first-admin", "PORTAL_INITIAL_ADMIN_CREATED", json.dumps(admin))):
        child = subprocess.run(["node", "--import", "tsx", f"scripts/{script}.ts"], input=data, env=env,
                               text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=180)
        book["initialization"][script] = child.returncode
        require(child.returncode == 0 and marker in child.stdout and db.is_file() and not db.is_symlink()
                and db.stat().st_nlink == 1, script + " failed")
        require(not native or NATIVE_READY in child.stdout, "missing bootstrap SQLite witness")
    env.update(PORTAL_PROFILE="demo", PORTAL_DEMO_DIR=str(work))
    log = work / "server.log"
    with log.open("xb") as output:
        server = subprocess.Popen(["node", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1",
                                   "-p", str(port)], env=env, stdout=output, stderr=subprocess.STDOUT)
        try:
            for _ in range(480):
                require(server.poll() is None, "Next exited before readiness")
                if b"Ready in" in log.read_bytes():
                    break
                time.sleep(.25)
            else:
                raise TimeoutError("loopback Next startup")
            yield base, admin
            require(server.poll() is None, "Next stopped unexpectedly")
            if native:
                require(NATIVE_READY in log.read_text(errors="replace"), "missing HTTP SQLite witness")
                print("RC22_NATIVE_INIT_AND_HTTP_READY", flush=True)
        finally:
            if server.poll() is None:
                server.terminate()
            try:
                server.wait(timeout=15)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()
                raise
            finally:
                book["serverExit"] = server.returncode


def context(browser, base):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, service_workers="block",
                              locale="zh-CN", timezone_id="UTC")
    ctx.set_default_timeout(30000)
    ctx.set_default_navigation_timeout(90000)
    ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base + "/") else r.abort())
    ctx.route_web_socket("**/*", lambda ws: ws.close())
    return ctx


class Session:
    def __init__(self, base, browser, out, book):
        self.base, self.out, self.book = base, out, book
        self.admin, self.visitor = context(browser, base), context(browser, base)
        self.scope = None
        self.planned = {r["画面编号"]: r for r in visual_rows()}
        for ctx in (self.admin, self.visitor):
            ctx.on("weberror", lambda _error: book["pageErrors"].append(book["current"]))

    def login(self, account):
        login = self.admin.request.post(self.base + "/api/users/login",
                                        data={"email": account["email"], "password": account["password"]},
                                        headers={"origin": self.base}, max_redirects=0, timeout=90000)
        require(login.status == 200, "synthetic login failed")
        before = self.refresh()
        require(before["sites"] == [] and before["role"] == "super_admin"
                and before["actorId"] == str(login.json()["user"]["id"]), "wrong starting actor or site")
        anonymous = self.visitor.request.get(self.base + "/api/builder/v1/sites", max_redirects=0)
        require(anonymous.status == 401 and anonymous.json()["code"] == "LOGIN", "visitor can enter studio")
        self.book["actor"] = {"role": before["role"], "sites": 0, "anonymousStudio": anonymous.status}

    def refresh(self):
        self.scope = None
        result = self.api("GET", "sites")
        self.scope = result["sessionScope"]
        require(re.fullmatch(r"[A-Za-z0-9_-]{43}", self.scope), "missing studio session")
        return result

    def api(self, method, path, body=None, status=200):
        require(method in ("GET", "POST", "PATCH") and not path.startswith("/") and ".." not in path
                and (method != "GET" or body is None), "unexpected builder operation")
        headers = {"origin": self.base, "x-portal-action": "builder"}
        if self.scope:
            headers["x-builder-session"] = self.scope
        response = self.admin.request.fetch(self.base + "/api/builder/v1/" + path, method=method,
                                            data=body, headers=headers, max_redirects=0, timeout=90000)
        action = {"method": method, "path": urlsplit(path).path, "status": response.status, "at": now()}
        self.book["actions"].append(action)
        require(response.status == status and "no-store" in response.headers.get("cache-control", ""),
                "unexpected builder status or cache policy")
        result = response.json()
        require(isinstance(result, dict), "missing builder response")
        for field in ("siteId", "revision", "eventId"):
            if str(result.get(field)).isdecimal():
                action[field] = str(result[field])
        if self.scope and 200 <= status < 300:
            require(result["sessionScope"] == self.scope, "unbound builder response")
        return result

    def rows(self, prefix):
        return [r for key, r in self.planned.items() if key.startswith(prefix + "-")]

    def begin(self, case_id):
        require(self.book["cases"][case_id]["status"] == "not-run", "duplicate browser case")
        self.book["current"] = case_id

    def capture(self, page, case_id):
        self.begin(case_id)
        require(not self.book["pageErrors"], "uncaught browser exception")
        size = page.viewport_size
        spec = self.planned.get(case_id)
        locale = page.locator("html").get_attribute("lang").split("-")[0]
        require(page.url.startswith(self.base + "/") and size and
                (not spec or (size["width"] == int(spec["宽度"]) and locale == spec["语言"])),
                "wrong origin, viewport or language")
        metadata = {}
        if case_id.startswith(("TH-", "SITE-", "IND-")):
            require(page.context == self.visitor and urlsplit(page.url).path.startswith("/sites/")
                    and "preview=" not in page.url, "public evidence requires anonymous published page")
            # Products use a dedicated detail route without a CMS page wrapper.
            marker = page.locator("[data-public-version]")
            if not (spec["站点或主题"] == "X-B" and spec["页面或结构"] == "任务详情"):
                version = marker.get_attribute("data-public-version")
                require(version and re.fullmatch("[a-f0-9]{64}", version)
                        and marker.get_attribute("data-public-language") == locale, "missing public version")
                metadata.update(publicVersion=version, pageId=marker.get_attribute("data-public-page"))
            if case_id.startswith(("TH-", "IND-")):
                frame = page.locator(".hyb-frame.hyp-portal:has(> main#hyb-main)")
                require(frame.count() == 1, "expected one site frame containing the main region")
                metadata["theme"] = frame.get_attribute("data-theme")
        else:
            require(page.context == self.admin, "studio evidence requires authenticated operator")
        text = page.locator("body").inner_text().strip()
        require(text, "empty browser page")
        target = self.out / (case_id + ".png")
        data = page.screenshot(type="png", scale="css", timeout=40000)
        with target.open("xb") as f:
            f.write(data)
        require(target.read_bytes() == data, "screenshot readback mismatch")
        self.book["cases"][case_id] = {
            "status": "captured", "at": now(), "route": urlsplit(page.url).path, "locale": locale,
            "file": target.name, "sha256": hashlib.sha256(data).hexdigest(), **size, **metadata,
            "contentSha256": hashlib.sha256(text.encode()).hexdigest(),
        }
        self.book["current"] = None


def main(group):
    os.umask(0o077)
    root = Path(os.environ["E12_BROWSER_OUTPUT"])
    sha = os.environ["E12_BROWSER_SHA"]
    require(__debug__ and sys.platform.startswith("linux") and Path.cwd() == ROOT and private(root),
            "frozen runner required")
    candidate(sha)
    build = (ROOT / ".next/BUILD_ID").read_text().strip()
    previous = json.loads((root / "x1.json").read_text())
    require(previous["candidate"] == sha and previous["status"] == "passed" and previous["exit"] == 0
            and build and previous["build"] == build, "current candidate X1 build required")
    parent = Path(os.environ.get("TMPDIR", "/tmp"))
    require(parent == Path("/tmp") or (parent.parent == Path("/tmp") and private(parent)
            and re.fullmatch("hy-e12-sqlite-[a-z0-9_-]{8}", parent.name)), "invalid fixture parent")
    out = root / group
    out.mkdir(mode=0o700)
    book = {"suite": group, "candidate": sha, "build": build, "started": now(), "status": "blocked",
            "cases": {key: {"status": "not-run"} for key in BROWSER_CASES[group]},
            "current": None, "actions": [], "initialization": {}, "failure": None, "pageErrors": []}
    try:
        with tempfile.TemporaryDirectory(prefix="hy-rc22-", dir=parent) as work:
            with serve(Path(work), secrets.token_hex(32), book) as (base, account), sync_playwright() as pw:
                browser = pw.chromium.launch(args=["--disable-dev-shm-usage", "--disable-background-networking"])
                try:
                    book["chromium"] = browser.version
                    session = Session(base, browser, out, book)
                    session.login(account)
                    if group == "qy-studio":
                        from studio import STUDIO_CASES, run_studio
                        require(sorted(STUDIO_CASES) == sorted(book["cases"]), "studio case list changed")
                        run_studio(session)
                    else:
                        from matrix import run_matrix
                        run_matrix(session)
                    require(all(r["status"] == "captured" for r in book["cases"].values()), "incomplete suite")
                    require(not book["pageErrors"], "uncaught browser exception")
                finally:
                    browser.close()
        candidate(sha)
        book["status"] = "captured"
    except Exception as error:
        # Playwright exception messages can contain submitted data or signed links.
        failed = book["current"]
        if failed:
            book["cases"][failed]["status"] = "failed"
        book["failure"] = {"type": type(error).__name__, "id": failed,
                           "frames": [f"{Path(f.filename).name}:{f.lineno}"
                                      for f in traceback.extract_tb(error.__traceback__)]}
        print("RC22_BLOCKED", group, book["failure"], flush=True)
        return 1
    finally:
        book["ended"] = now()
        record(out / "index.json", book)
    print("RC22_CAPTURED", group, len(book["cases"]), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
