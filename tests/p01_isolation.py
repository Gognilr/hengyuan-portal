"""P01 acceptance against a freshly initialized disposable Compose project."""

import argparse
import hashlib
import json
import struct
import subprocess
import urllib.error
import urllib.request
import zlib
from pathlib import Path


def png(rgb):
    def chunk(kind, data):
        return (struct.pack("!I", len(data)) + kind + data
                + struct.pack("!I", zlib.crc32(kind + data)))

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack("!IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\0" + bytes(rgb)))
            + chunk(b"IEND", b""))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project")
    parser.add_argument("out", type=Path)
    parser.add_argument("--hytcl-port", type=int, default=8081)
    parser.add_argument("--verify-port", type=int, default=8082)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    compose = ("docker", "compose", "-p", args.project, "-f", "deploy/docker-compose.yml")
    sites = {"hytcl": f"http://127.0.0.1:{args.hytcl_port}",
             "verify": f"http://127.0.0.1:{args.verify_port}"}

    def run(*command, expected=0):
        result = subprocess.run(command, capture_output=True, encoding="utf-8",
                                errors="replace", timeout=120)
        print(json.dumps(command, ensure_ascii=False), f"exit={result.returncode}", flush=True)
        if result.stdout:
            print(result.stdout.strip(), flush=True)
        if result.stderr:
            print(result.stderr.strip(), flush=True)
        assert result.returncode == expected, command
        return result.stdout.strip()

    def wp(site, *command):
        return run(*compose, "exec", "-T", "--user", "www-data", f"php-{site}", "wp", *command)

    def get(url, expected=200):
        try:
            response = urllib.request.urlopen(url, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            data = response.read()
            sha = hashlib.sha256(data).hexdigest()
            print(f"GET {url} -> {response.status} {response.headers.get('Content-Type')} SHA-256={sha}")
            assert response.status == expected, url
            return data

    css = "/app/themes/group-theme/assets/site.css"
    js = "/app/plugins/group-core/assets/blocks.js"
    assets = {}
    uploads = {}
    for site, origin in sites.items():
        wp(site, "--version")
        wp(site, "core", "version")
        wp(site, "theme", "is-active", "group-theme")
        wp(site, "plugin", "is-active", "group-core")
        modules = json.loads(wp(site, "option", "get", "group_enabled_modules", "--format=json"))
        assert "M03" in modules
        home = get(origin + "/")
        assert css.encode() in home
        assert b"user_login" in get(origin + "/wp/wp-login.php")
        assets[site] = [get(origin + css), get(origin + js)]
        for asset, source in zip(assets[site], ("packages/group-theme/assets/site.css",
                                                 "packages/group-core/assets/blocks.js")):
            # Docker copies the exact build-context bytes, including line endings.
            assert asset == Path(source).read_bytes(), source

        title = f"p01-{site}-fictional-product"
        post = wp(site, "post", "create", "--post_type=hg_product", "--post_status=publish",
                  f"--post_title={title}", "--porcelain")
        product_url = wp(site, "post", "url", post)
        assert title.encode() in get(product_url)
        other = "verify" if site == "hytcl" else "hytcl"
        assert wp(other, "post", "list", "--post_type=hg_product",
                  f"--name={title}", "--format=ids") == ""
        run(*compose, "exec", "-T", "--user", "www-data", f"php-{site}", "php", "-r",
            f'$db = @new mysqli("mariadb", getenv("DB_USER"), getenv("DB_PASSWORD")); '
            f'mysqli_report(MYSQLI_REPORT_OFF); exit($db->select_db("wp_{other}") ? 9 : 0);')

        local_file = args.out / site / "same.png"
        local_file.parent.mkdir(exist_ok=True)
        pixels = (255, 0, 0) if site == "hytcl" else (0, 0, 255)
        local_file.write_bytes(png(pixels))
        run(*compose, "cp", str(local_file), f"php-{site}:/tmp/same.png")
        attachment = wp(site, "media", "import", "/tmp/same.png", "--porcelain")
        upload_url = wp(site, "eval", f"echo wp_get_attachment_url({attachment});")
        downloaded = get(upload_url)
        assert downloaded == local_file.read_bytes(), upload_url
        if site == "hytcl":
            get(sites["verify"] + upload_url.removeprefix(origin), 404)
        (local_file.parent / "download.png").write_bytes(downloaded)
        uploads[site] = (upload_url, downloaded)

        wp(site, "option", "update", "group_contact_phone", f"p01-editor-{site}")
        wp(site, "option", "update", "group_enabled_modules", json.dumps(list(reversed(modules))),
           "--format=json")
        run(*compose, "exec", "-T", "--user", "www-data", f"php-{site}", "sh", "/srv/ops/init-site.sh")
        assert wp(site, "post", "get", post, "--field=post_title") == title
        assert wp(site, "option", "get", "group_contact_phone") == f"p01-editor-{site}"
        assert json.loads(wp(site, "option", "get", "group_enabled_modules",
                             "--format=json")) == list(reversed(modules))
        assert get(upload_url) == downloaded

    assert assets["hytcl"] == assets["verify"]
    hytcl_url, hytcl_file = uploads["hytcl"]
    verify_url, verify_file = uploads["verify"]
    assert hytcl_url.removeprefix(sites["hytcl"]) == verify_url.removeprefix(sites["verify"])
    assert hytcl_file != verify_file
    run(*compose, "stop", "php-hytcl")
    try:
        get(sites["hytcl"] + "/", 502)
        get(sites["verify"] + "/")
        get(sites["verify"] + "/wp/wp-login.php")
        assert get(verify_url) == verify_file
    finally:
        run(*compose, "start", "php-hytcl")


if __name__ == "__main__":
    main()
