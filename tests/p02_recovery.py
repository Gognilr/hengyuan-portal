"""Exercise P02 against a running P01 project with fictional data."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import time
import urllib.error
import urllib.request

from p01_isolation import png


def run(*args, data=None, failure=None):
    started = time.monotonic()
    result = subprocess.run(args, input=data, capture_output=True, timeout=300)
    stdout = result.stdout.decode("utf-8", errors="replace").strip()
    stderr = result.stderr.decode("utf-8", errors="replace").strip()
    print(json.dumps(args, ensure_ascii=False), f"exit={result.returncode}",
          f"elapsed={time.monotonic() - started:.2f}s")
    for output in (stdout, stderr):
        if output:
            print(output)
    if failure:
        assert result.returncode != 0 and failure in stderr, args
    else:
        assert result.returncode == 0, args
    return stdout


class LocalRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        assert newurl.startswith("http://127.0.0.1:"), newurl
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def get(origin, path, status=200):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), LocalRedirect())
    try:
        response = opener.open(origin + path, timeout=20)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        body = response.read()
        print(f"GET {origin + path} -> {response.status} {response.url}"
              f" SHA-256={hashlib.sha256(body).hexdigest()}")
        assert response.status == status and response.url.startswith(origin + "/")
        return body


def containers(project):
    output = run("docker", "ps", "--format", "{{.ID}} {{.Label \"com.docker.compose.service\"}}",
                 "--filter", f"label=com.docker.compose.project={project}")
    return {site: container for container, site in (row.split() for row in output.splitlines())}


def layout(container):
    return json.loads(run("docker", "inspect", "--format", "{{json .Mounts}}", container))


def wp(container, *args):
    return run("docker", "exec", "--user", "www-data", "-e", "DISABLE_WP_CRON=true",
               container, "wp", *args)


def file_hash(container, path):
    return run("docker", "exec", "--user", "www-data", container, "sha256sum", path).split()[0]


def entry(name, *args, **kwargs):
    bash = os.environ.get("P02_BASH", "bash")
    return run(bash, f"ops/{name}.sh", *args, **kwargs)


def negative_checks(out, compose_file):
    config = json.loads(compose_file.read_text(encoding="utf-8"))
    php = "php-hytcl"
    fault = f"hengyuan-p02-fault-{secrets.token_hex(6)}"
    config["name"] = fault
    config["services"]["nginx"].pop("ports")
    private = config["services"][php]["volumes"].pop()
    assert private == "private:/srv/private"
    fault_file = out / "fault-compose.json"
    compose = ("docker", "compose", "-p", fault, "-f", str(fault_file))
    try:
        fault_file.write_text(json.dumps(config), encoding="utf-8")
        run(*compose, "up", "-d", "--wait", "--wait-timeout", "240")
        missing = out / "missing-private"
        entry("backup", "hytcl", "--project", fault, "--out", str(missing),
              failure="missing required mount /srv/private")
        assert not missing.exists()

        config["services"][php]["volumes"].append(private)
        config["services"][php]["environment"]["DB_NAME"] = "p02_fixture_missing_database"
        fault_file.write_text(json.dumps(config), encoding="utf-8")
        run(*compose, "up", "-d", "--wait", php)
        denied = out / "export-failed"
        entry("backup", "hytcl", "--project", fault, "--out", str(denied), failure="mariadb-dump:")
        assert not denied.exists()
        assert set(containers(fault)) == {"nginx", "mariadb", php}
    finally:
        run(*compose, "down", "--volumes")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project")
    parser.add_argument("out", type=Path)
    parser.add_argument("--source-port", type=int, default=18081)
    parser.add_argument("--peer-port", type=int, default=18082)
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir()
    origin = f"http://127.0.0.1:{args.source_port}"
    peer = f"http://127.0.0.1:{args.peer_port}"
    source = containers(args.project)
    php = source["php-hytcl"]
    token = "p02-fictional-" + secrets.token_hex(4)
    public = png((8, 52, 144))
    private = b"P02 fictional private attachment\x00\xff\r\n"
    (out / "public-fixture.png").write_bytes(public)
    (out / "private-fixture.bin").write_bytes(private)
    public_name = token + ".png"
    private_name = token + ".bin"
    private_path = "/srv/private/" + private_name
    for path, contents in (("/tmp/" + public_name, public), (private_path, private)):
        run("docker", "exec", "-i", "--user", "www-data", php, "sh", "-c",
            'cat > "$1"', "sh", path, data=contents)
    attachment = wp(php, "media", "import", "/tmp/" + public_name, "--porcelain")
    relative = wp(php, "post", "meta", "get", attachment, "_wp_attached_file")
    public_path = "/srv/app/web/app/uploads/" + relative
    public_url = "/app/uploads/" + relative
    post = wp(php, "post", "create", "--post_type=post", "--post_status=publish",
              f"--post_title={token}", f"--post_content=<p>{token}</p>"
              f'<img src="{origin}{public_url}" alt="{token}">', "--porcelain")
    wp(php, "post", "update", attachment, f"--post_parent={post}")
    wp(php, "post", "meta", "update", post, "p02_fixture_private_file", private_name)
    wp(php, "post", "meta", "update", post, "p02_fixture_public_attachment", attachment)
    wp(php, "option", "update", "p02_fixture_serialized",
       json.dumps({"public": origin + public_url, "private": private_name}), "--format=json")
    post_url = wp(php, "post", "url", post)
    assert post_url.startswith(origin + "/")
    post_path = post_url.removeprefix(origin)

    def assert_site(container, expected_origin):
        assert wp(container, "post", "get", post, "--field=post_title") == token
        assert wp(container, "post", "get", attachment, "--field=post_parent") == post
        assert wp(container, "post", "meta", "get", attachment, "_wp_attached_file") == relative
        assert wp(container, "post", "meta", "get", post, "p02_fixture_private_file") == private_name
        assert wp(container, "post", "meta", "get", post, "p02_fixture_public_attachment") == attachment
        assert json.loads(wp(container, "option", "get", "p02_fixture_serialized", "--format=json")) == {
            "public": expected_origin + public_url, "private": private_name}
        expected_content = wp(container, "post", "get", post, "--field=post_content")
        assert expected_origin + public_url in expected_content
        assert file_hash(container, public_path) == hashlib.sha256(public).hexdigest()
        assert file_hash(container, private_path) == hashlib.sha256(private).hexdigest()
        assert token.encode() in get(expected_origin, post_path)
        assert get(expected_origin, public_url) == public
        assert private not in get(expected_origin, "/app/uploads/" + private_name, 404)

    assert_site(php, origin)
    assert get(peer, "/")
    get(peer, public_url, 404)
    bundle = out / "backup"
    entry("backup", "hytcl", "--project", args.project, "--out", str(bundle))
    manifest = json.loads(bundle.joinpath("manifest.json").read_text(encoding="utf-8"))
    assert manifest["project"] == args.project and manifest["site"] == "hytcl"
    source_mounts = {item["Destination"]: item["Source"] for item in layout(php)}
    for kind, target in (("public", "/srv/app/web/app/uploads"), ("private", "/srv/private")):
        assert manifest["sources"][kind]["Source"] == source_mounts[target]

    damaged = out / "damaged"
    shutil.copytree(bundle, damaged)
    with (damaged / "private.tar.gz").open("ab") as stream:
        stream.write(b"corruption")
    before = set(out.iterdir())
    entry("restore", str(damaged), failure="SHA-256 mismatch for private.tar.gz")
    assert set(out.iterdir()) == before

    entry("restore", str(bundle))
    state_file, = out.glob("hengyuan-restore-*/restored.json")
    state = json.loads(state_file.read_text(encoding="utf-8"))
    recovered = containers(state["project"])
    assert set(recovered) == {"php-hytcl", "mariadb", "nginx"}
    assert not set(source.values()).intersection(recovered.values())
    for service, key in (("php-hytcl", "php"), ("mariadb", "mariadb"), ("nginx", "nginx")):
        expected = manifest["images"][key]
        image = run("docker", "inspect", "--format", "{{.Image}}", recovered[service])
        assert image == expected["id"]
        descriptor = json.loads(run("docker", "inspect", "--format",
                                    "{{json .ImageManifestDescriptor}}", recovered[service]))
        assert descriptor["digest"] == expected["manifest"]
        assert not {item["Source"] for item in layout(recovered[service])}.intersection(
            item["Source"] for item in layout(source[service]))
    restored_origin = state["origin"]
    assert restored_origin != origin
    assert_site(recovered["php-hytcl"], restored_origin)
    assert get(restored_origin, "/wp/wp-login.php")
    negative_checks(out, state_file.with_name("compose.json"))
    assert containers(args.project) == source
    assert_site(php, origin)
    assert get(peer, "/wp/wp-login.php")
    get(peer, public_url, 404)
    out.joinpath("page-check.json").write_text(json.dumps({
        "source": origin, "restored": restored_origin, "page": post_path,
        "title": token, "public": public_url,
    }), encoding="utf-8")


if __name__ == "__main__":
    main()
