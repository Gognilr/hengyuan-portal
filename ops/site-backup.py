"""Back up and restore a single site on the local Compose baseline."""

import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import secrets
import socket
import subprocess
import sys
import tarfile
import tempfile


SITE_PORTS = {"hytcl": 8081, "verify": 8082, "hyshjt": 8083, "sdrlxc": 8084}
VOLUME_PATHS = {"public": "/srv/app/web/app/uploads", "private": "/srv/private"}
ARTIFACTS = ("db.sql", "public.tar.gz", "private.tar.gz", "manifest.json")
LOCAL_ORIGIN = r"http://127\.0\.0\.1:[0-9]{1,5}"


def docker(*args, **kwargs):
    return subprocess.run(("docker", *args), check=True, **kwargs)


def docker_text(*args):
    return docker(*args, stdout=subprocess.PIPE, encoding="utf-8").stdout.strip()


def local_docker():
    endpoint = os.environ.get("DOCKER_HOST")
    if os.environ.get("DOCKER_CONTEXT") or not endpoint:
        endpoint = docker_text("context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
    if not endpoint.startswith(("npipe://", "unix://")):
        raise ValueError("a local Docker socket or named pipe is required")


def service(project, name):
    ids = docker_text("ps", "-q", "--filter", f"label=com.docker.compose.project={project}",
                      "--filter", f"label=com.docker.compose.service={name}",
                      "--filter", "label=com.docker.compose.oneoff=False").splitlines()
    if len(ids) != 1:
        raise ValueError(f"expected one running {project}/{name} container, found {len(ids)}")
    return json.loads(docker_text("container", "inspect", ids[0]))[0]


def environment(container):
    return dict(pair.split("=", 1) for pair in container["Config"]["Env"])


def inspect_image(reference, platform=None):
    option = ("--platform", platform) if platform else ()
    return json.loads(docker_text("image", "inspect", *option, reference))[0]


def image_record(container):
    descriptor = container["ImageManifestDescriptor"]
    platform = descriptor["platform"]
    platform_name = "/".join(platform[key] for key in ("os", "architecture", "variant")
                             if platform.get(key))
    reference = container["Config"]["Image"]
    image_id = inspect_image(reference)["Id"]
    if inspect_image(image_id, platform_name)["Descriptor"]["digest"] != descriptor["digest"]:
        raise ValueError(f"local image {reference} differs from the running container")
    return {"id": image_id, "platform": platform_name, "manifest": descriptor["digest"],
            "config": container["Image"]}


def mount(container, target):
    found = [item for item in container["Mounts"] if item["Destination"] == target]
    if len(found) != 1 or found[0]["Type"] not in ("volume", "bind"):
        raise ValueError(f"missing required mount {target} on {container['Name']}")
    if any(item["Destination"].startswith(target + "/") for item in container["Mounts"]):
        raise ValueError(f"nested mount under {target} on {container['Name']}")
    return {key: found[0][key] for key in ("Type", "Name", "Source", "Destination", "RW")
            if key in found[0]}


def sha256(path):
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def check_archive(path):
    with gzip.open(path, "rb") as stream:
        seen = set()
        with tarfile.open(fileobj=stream, mode="r|") as archive:
            for item in archive:
                name = PurePosixPath(item.name)
                if (name.is_absolute() or ".." in name.parts or name in seen
                        or not (item.isdir() or item.isreg())):
                    raise ValueError(f"unsupported entry {item.name!r} in {path.name}")
                seen.add(name)
        if PurePosixPath(".") not in seen:
            raise ValueError(f"missing volume root in {path.name}")
        while stream.read(1024 * 1024):
            pass  # Read through the gzip trailer to check its CRC.


def check_dump(path):
    with path.open("rb") as data:
        head = data.read(4096)
        data.seek(max(path.stat().st_size - 4096, 0))
        tail = data.read()
    if b"-- MariaDB dump" not in head or b"-- Dump completed on " not in tail:
        raise ValueError("MariaDB dump is incomplete")


def database_command(container, program, user, password, *args, **kwargs):
    # Docker copies MYSQL_PWD from the client environment without putting it in argv.
    docker("exec", "-i", "-e", "MYSQL_PWD", container["Id"], program,
           "--protocol=tcp", "--host=127.0.0.1", f"--user={user}", *args,
           env={**os.environ, "MYSQL_PWD": password}, **kwargs)


def backup(args):
    started = datetime.now(timezone.utc)
    php = service(args.project, f"php-{args.site}")
    db = service(args.project, "mariadb")
    nginx = service(args.project, "nginx")
    env = environment(php)
    origin = env.get("WP_HOME", "")
    if (env.get("SITE_ID") != args.site or env.get("DB_HOST") != "mariadb"
            or env.get("DATABASE_URL") or not re.fullmatch(LOCAL_ORIGIN, origin)
            or env.get("WP_SITEURL") != origin + "/wp"):
        raise ValueError("source must use the local site's PHP and MariaDB configuration")
    networks = php["NetworkSettings"]["Networks"]
    if not any(name in networks and "mariadb" in (settings.get("Aliases") or [])
               for name, settings in db["NetworkSettings"]["Networks"].items()):
        raise ValueError("source PHP and MariaDB do not share the database network")
    database = env.get("DB_NAME", "")
    prefix = env.get("DB_PREFIX") or "wp_"
    if not all(re.fullmatch(r"[a-zA-Z0-9_]+", name) for name in (database, prefix)):
        raise ValueError("invalid source database name or table prefix")
    mounts = {kind: mount(php, path) for kind, path in VOLUME_PATHS.items()}
    public_proxy = mount(nginx, f"/srv/media/{args.site}")
    database_mount = mount(db, "/var/lib/mysql")
    if public_proxy["RW"] or public_proxy["Source"] != mounts["public"]["Source"]:
        raise ValueError("source Nginx must serve the site's actual public volume read-only")
    if len({item["Source"] for item in (*mounts.values(), database_mount)}) != 3:
        raise ValueError("source database, public and private mounts must be distinct")

    out = args.out or Path(tempfile.gettempdir()) / "hengyuan-backups" / (
        f"{args.site}-{started:%Y%m%dT%H%M%SZ}-{secrets.token_hex(4)}")
    out = out.resolve()
    if out.exists():
        raise ValueError(f"backup destination already exists at {out}")
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".backup-", dir=out.parent) as staging:
        bundle = Path(staging) / "bundle"
        bundle.mkdir(mode=0o700)
        with (bundle / "db.sql").open("wb") as dump:
            database_command(db, "mariadb-dump", env["DB_USER"], env["DB_PASSWORD"],
                             "--single-transaction", "--quick", "--no-tablespaces", "--hex-blob",
                             "--default-character-set=utf8mb4", database, stdout=dump)
        check_dump(bundle / "db.sql")
        for kind, path in VOLUME_PATHS.items():
            archive = bundle / f"{kind}.tar.gz"
            with archive.open("wb") as stream:
                docker("exec", php["Id"], "tar", "--one-file-system", "-czf", "-", "-C",
                       path, ".", stdout=stream)
            check_archive(archive)
        manifest = {
            "version": 1, "site": args.site, "project": args.project, "origin": origin,
            "started_at": started.isoformat(), "completed_at": datetime.now(timezone.utc).isoformat(),
            "database": database, "table_prefix": prefix,
            "sources": {"database": database_mount, **mounts},
            "images": {key: image_record(container) for key, container in
                       (("mariadb", db), ("php", php), ("nginx", nginx))},
        }
        write_json(bundle / "manifest.json", manifest)
        (bundle / "SHA256SUMS").write_text(
            "".join(f"{sha256(bundle / name)}  {name}\n" for name in ARTIFACTS),
            encoding="ascii", newline="\n")
        bundle.rename(out)
    print(f"backup={out}")


def read_bundle(bundle):
    checksums = bundle.joinpath("SHA256SUMS").read_text(encoding="ascii").splitlines()
    if len(checksums) != len(ARTIFACTS):
        raise ValueError("backup must contain checksums for all four artifacts")
    for name, line in zip(ARTIFACTS, checksums):
        if line != f"{sha256(bundle / name)}  {name}":
            raise ValueError(f"SHA-256 mismatch for {name}")
    check_dump(bundle / "db.sql")
    for kind in VOLUME_PATHS:
        check_archive(bundle / f"{kind}.tar.gz")
    manifest = json.loads(bundle.joinpath("manifest.json").read_text(encoding="utf-8"))
    if (manifest["version"] != 1 or manifest["site"] not in SITE_PORTS
            or not re.fullmatch(LOCAL_ORIGIN, manifest["origin"])
            or not re.fullmatch(r"[a-zA-Z0-9_]+", manifest["table_prefix"])):
        raise ValueError("unsupported backup manifest")
    for key in ("mariadb", "php", "nginx"):
        image = manifest["images"][key]
        if not all(re.fullmatch(r"sha256:[0-9a-f]{64}", image[field])
                   for field in ("id", "manifest", "config")):
            raise ValueError(f"invalid {key} image digest")
        if inspect_image(image["id"], image["platform"])["Descriptor"]["digest"] != image["manifest"]:
            raise ValueError(f"local {key} image does not match the backup's platform manifest")
    return manifest


def recovery_config(manifest, project, port, password, root_password):
    site = manifest["site"]
    php = f"php-{site}"
    database = f"wp_{site}"
    origin = f"http://127.0.0.1:{port}"
    config = {
        "name": project,
        "networks": {"backend": {"internal": True}, "frontend": {}},
        "volumes": {"database": {}, "public": {}, "private": {}},
        "services": {
            "mariadb": {
                "networks": ["backend"],
                "environment": {
                    "MARIADB_DATABASE": database, "MARIADB_USER": database,
                    "MARIADB_PASSWORD": password, "MARIADB_ROOT_PASSWORD": root_password,
                },
                "volumes": ["database:/var/lib/mysql"],
                "healthcheck": {
                    "test": ["CMD", "healthcheck.sh", "--connect", "--innodb_initialized"],
                    "interval": "2s", "timeout": "3s", "start_period": "180s", "retries": 20,
                },
            },
            php: {
                "networks": ["backend"],
                "depends_on": {"mariadb": {"condition": "service_healthy"}},
                "environment": {
                    "SITE_ID": site, "WP_ENV": "development", "DISABLE_WP_CRON": "true",
                    "WP_HOME": origin, "WP_SITEURL": origin + "/wp",
                    "DB_HOST": "mariadb", "DB_NAME": database, "DB_USER": database,
                    "DB_PASSWORD": password, "DB_PREFIX": manifest["table_prefix"],
                },
                "volumes": [f"{kind}:{path}" for kind, path in VOLUME_PATHS.items()],
            },
            "nginx": {
                "networks": ["frontend", "backend"],
                "depends_on": [php],
                "ports": [f"127.0.0.1:{port}:{SITE_PORTS[site]}"],
                "volumes": [f"public:/srv/media/{site}:ro"],
            },
        },
    }
    for service_name, image in (("mariadb", "mariadb"), (php, "php"), ("nginx", "nginx")):
        service_config = config["services"][service_name]
        service_config["image"] = manifest["images"][image]["id"]
        service_config["platform"] = manifest["images"][image]["platform"]
        service_config["pull_policy"] = "never"
    return config


def restore(args):
    bundle = args.bundle.resolve()
    manifest = read_bundle(bundle)
    site = manifest["site"]
    project = f"hengyuan-restore-{site}-{secrets.token_hex(8)}"
    state = bundle.parent / project
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", args.port))
        port = listener.getsockname()[1]
    password, root_password = secrets.token_hex(24), secrets.token_hex(24)
    config = recovery_config(manifest, project, port, password, root_password)
    state.mkdir(mode=0o700)
    compose_file = state / "compose.json"
    write_json(compose_file, config)
    compose_file.chmod(0o600)
    print(f"project={project}\ncompose={compose_file}", flush=True)
    compose = ("compose", "-p", project, "-f", str(compose_file))
    php_name = f"php-{site}"
    docker(*compose, "up", "-d", "--wait", "--wait-timeout", "240", php_name)
    php = service(project, php_name)
    db = service(project, "mariadb")
    database = f"wp_{site}"
    with (bundle / "db.sql").open("rb") as dump:
        database_command(db, "mariadb", database, password, database, stdin=dump)
    for kind, path in VOLUME_PATHS.items():
        mount(php, path)
        with (bundle / f"{kind}.tar.gz").open("rb") as archive:
            docker("exec", "-i", php["Id"], "tar", "-xzpf", "-", "-C", path, stdin=archive)
    wp = ("exec", "--user", "www-data", php["Id"], "wp", "--skip-plugins", "--skip-themes")
    docker(*wp, "core", "is-installed")
    origin = f"http://127.0.0.1:{port}"
    if manifest["origin"] != origin:
        docker(*wp, "search-replace", manifest["origin"], origin, "--all-tables",
               "--skip-columns=guid", "--report-changed-only", "--precise")
    docker(*compose, "up", "-d", "--no-deps", "--wait", "--wait-timeout", "30", "nginx")
    write_json(state / "restored.json",
               {"project": project, "origin": origin, "site": site, "bundle": str(bundle)})
    print(f"restored={origin}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    save = commands.add_parser("backup")
    save.add_argument("site", choices=SITE_PORTS)
    save.add_argument("--project", default=os.environ.get("COMPOSE_PROJECT_NAME"))
    save.add_argument("--out", type=Path)
    load = commands.add_parser("restore")
    load.add_argument("bundle", type=Path)
    load.add_argument("--port", type=int, default=0)
    args = parser.parse_args()
    if args.command == "backup" and not args.project:
        save.error("--project or COMPOSE_PROJECT_NAME is required")
    if args.command == "restore" and not 0 <= args.port <= 65535:
        load.error("--port must be between 0 and 65535 (0 chooses an available port)")
    try:
        local_docker()
        (backup if args.command == "backup" else restore)(args)
    except subprocess.CalledProcessError as error:
        print(f"{args.command} failed: Docker command exited {error.returncode}", file=sys.stderr)
        return 1
    except (OSError, EOFError, ValueError, KeyError, tarfile.TarError) as error:
        print(f"{args.command} failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
