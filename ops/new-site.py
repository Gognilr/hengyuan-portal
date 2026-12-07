#!/usr/bin/env python3
"""
参数化新站生成与在线开通脚本（P08 / V01）。

职责：
1. 按参数生成 sites/<site>/site.yaml、sites/<site>/home.json、deploy/nginx/<site>.conf、
   deploy/mariadb-init/site-<site>.sql 与 deploy/sites/<site>.compose.yml，不再手工改四处文件；
2. 传入 --provision --project <compose_project> 时，在既有运行中的 Docker 环境内自动建库建账号、
   基于同一版制品镜像拉起 php-<site> 并重载 nginx、执行站点初始化与 HTTP 健康探测，记录实测耗时；
3. 传入 --cleanup --project <compose_project> 时，停止并移除该临时新站容器/库/生成文件。
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def run_cmd(cmd, env=None, input_text=None, check=True):
    proc = subprocess.run(
        cmd,
        cwd=str(ROOT),
        env=env,
        input=input_text,
        text=True,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
    )
    if check and proc.returncode != 0:
        raise RuntimeError(
            f"Command failed ({proc.returncode}): {' '.join(cmd)}\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
        )
    return proc


def validate_site_id(site_id: str) -> str:
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{1,23}", site_id):
        raise ValueError(f"非法站点标识（仅允许小写字母/数字/-/_，长度 2-24）：{site_id}")
    if site_id in {"mariadb", "nginx", "mailpit", "default"}:
        raise ValueError(f"保留名称不可作为站点标识：{site_id}")
    return site_id


def render_site_yaml(args) -> str:
    modules = [m.strip() for m in args.modules.split(",") if m.strip()]
    mod_str = ", ".join(modules)
    en_name = args.en_name or f"{args.site.upper()} Portal"
    return f"""# 由 ops/new-site.py 自动生成的站点配置
site: {args.site}
name: {args.name}
en_name: {en_name}
tagline: {args.tagline}
en_tagline: {args.en_tagline}
port: {args.port}
domain_local: http://127.0.0.1:{args.port}
brand:
  primary: "{args.primary}"
  hover: "{args.hover}"
  graphite: "#222629"
  background: "#FFFFFF"
  mist: "#F2F4F7"
  header_style: "{args.header_style}"
contact:
  phone: "0534-0000-{args.port}（测试）"
  email: "{args.site}-demo@example.test"
  address: "本地测试园区 {args.site}（虚构）"
  icp: "鲁ICP备0000{args.port}号-测试"
  copyright: "© 2026 {args.name}（本地测试站）"
navigation:
  primary:
    - label: 企业概况
      en_label: About
      url: /about/
      module: M01
    - label: 新闻动态
      en_label: News
      url: /news/
      module: M02
    - label: 公示披露
      en_label: Disclosures
      url: /notices/
      module: M09
    - label: 资料下载
      en_label: Downloads
      url: /downloads/
      module: M14
    - label: 联系我们
      en_label: Contact
      url: /contact/
      module: M11
  footer:
    - label: 企业概况
      en_label: About
      url: /about/
      module: M01
    - label: 资料下载
      en_label: Downloads
      url: /downloads/
      module: M14
    - label: 联系我们
      en_label: Contact
      url: /contact/
      module: M11
pages:
  - slug: about
    title: 企业概况
    en_title: About Us
    module: M01
    blocks:
      - block: group/company-profile
        attrs:
          heading: "{args.name}概况"
          intro: "{args.tagline}"
          speechTitle: "站点说明"
          speech: "本站点由参数化脚本基于共享制品自动开通，数据与媒体卷完全独立。"
          culture: "共享内核 · 独立数据 · 快速建站"
  - slug: downloads
    title: 资料下载
    en_title: Downloads
    template: page-downloads.php
    module: M14
  - slug: contact
    title: 联系我们
    en_title: Contact Us
    template: page-contact.php
    module: M11
modules_enabled: [{mod_str}]
languages: [zh, en]
"""


def render_home_json(args) -> str:
    en_name = args.en_name or f"{args.site.upper()} Portal"
    doc = {
        "site": args.site,
        "note": "由 ops/new-site.py 自动生成的空白新站首页编排。",
        "blocks": [
            {
                "block": "group/hero",
                "attrs": {
                    "title": args.name,
                    "subtitle": args.tagline,
                    "ctaText": "联系我们",
                    "ctaUrl": "/contact/",
                    "caption": f"{args.name} 空白新站示意",
                },
            },
            {"block": "group/news-list", "attrs": {"heading": "最新动态", "count": 5}},
            {"block": "group/disclosure-list", "attrs": {"heading": "公示披露", "count": 5}},
            {
                "block": "group/contact-cta",
                "attrs": {
                    "heading": "在线咨询",
                    "summary": f"欢迎联系 {args.name}。",
                    "text": "联系我们",
                    "url": "/contact/",
                },
            },
        ],
        "en_blocks": [
            {
                "block": "group/hero",
                "attrs": {
                    "title": en_name,
                    "subtitle": args.en_tagline,
                    "ctaText": "Contact Us",
                    "ctaUrl": "/en/contact/",
                },
            }
        ],
    }
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def render_nginx_conf(site_id: str, internal_port: int) -> str:
    return f"""server {{
    listen {internal_port};
    server_name _;
    root /srv/app/web;
    index index.php;
    client_max_body_size 5m;
    resolver 127.0.0.11 valid=5s ipv6=off;
    set $php_backend php-{site_id}:9000;

    set $skip_cache 1;
    if ($request_uri ~* "^/(contact|careers)/") {{
        set $skip_cache 0;
    }}
    if ($request_method != GET) {{
        set $skip_cache 1;
    }}
    if ($query_string != "") {{
        set $skip_cache 1;
    }}
    if ($http_cookie ~* "wordpress_logged_in_|comment_author|wp-postpass_") {{
        set $skip_cache 1;
    }}

    location ^~ /app/uploads/ {{
        alias /srv/media/{site_id}/;
        location ~* /\\.|\\.(?:php[0-9]*|phtml|phar|log|sql)(?:/|$) {{ deny all; }}
    }}
    location / {{ try_files $uri $uri/ /index.php?$args; }}
    location ~ /\\.|\\.(?:log|sql)$ {{ deny all; }}
    location ~ \\.php$ {{
        try_files $uri =404;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        fastcgi_param HTTP_X_REAL_IP $remote_addr;
        fastcgi_cache PORTAL_CACHE;
        fastcgi_cache_bypass $skip_cache;
        fastcgi_no_cache $skip_cache;
        fastcgi_cache_valid 200 60s;
        add_header X-Cache-Status $upstream_cache_status always;
        fastcgi_pass $php_backend;
    }}
}}
"""


def render_db_sql(site_id: str, db_pass: str) -> str:
    db_name = f"wp_{site_id.replace('-', '_')}"
    return f"""CREATE DATABASE IF NOT EXISTS `{db_name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '{db_name}'@'%' IDENTIFIED BY '{db_pass}';
GRANT ALL PRIVILEGES ON `{db_name}`.* TO '{db_name}'@'%';
FLUSH PRIVILEGES;
"""


def render_compose_override(site_id: str, host_port: int, internal_port: int, db_pass: str) -> str:
    db_name = f"wp_{site_id.replace('-', '_')}"
    env_port = f"{site_id.upper().replace('-', '_')}_PORT"
    return f"""# 由 ops/new-site.py 自动生成的单站 Compose 扩展（复用同一版 portal-app / portal-nginx 制品镜像）
services:
  php-{site_id}:
    image: ${{COMPOSE_PROJECT_NAME}}-portal-app:p01
    pull_policy: never
    restart: unless-stopped
    depends_on:
      mariadb:
        condition: service_healthy
    environment:
      SITE_ID: {site_id}
      DB_NAME: {db_name}
      DB_USER: {db_name}
      DB_PASSWORD: {db_pass}
      DB_HOST: mariadb
      WP_ENV: development
      WP_HOME: http://127.0.0.1:${{{env_port}:-{host_port}}}
      WP_SITEURL: http://127.0.0.1:${{{env_port}:-{host_port}}}/wp
      SMTP_HOST: mailpit
      SMTP_PORT: "1025"
      SMTP_FROM: noreply@{site_id}.local
    volumes:
      - {site_id}-uploads:/srv/app/web/app/uploads
      - {site_id}-private:/srv/private
      - ../sites/{site_id}:/srv/sites/{site_id}:ro

  nginx:
    depends_on:
      - php-{site_id}
    ports:
      - "127.0.0.1:${{{env_port}:-{host_port}}}:{internal_port}"
    volumes:
      - {site_id}-uploads:/srv/media/{site_id}:ro
      - ./nginx/{site_id}.conf:/etc/nginx/conf.d/{site_id}.conf:ro

volumes:
  {site_id}-uploads:
  {site_id}-private:
"""


def wait_http(url: str, timeout_s: float = 30.0) -> int:
    deadline = time.monotonic() + timeout_s
    last_err = None
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=5) as resp:
                if resp.status == 200:
                    return resp.status
        except Exception as exc:
            last_err = exc
        time.sleep(0.5)
    raise RuntimeError(f"等待 {url} 就绪超时: {last_err}")


def main():
    parser = argparse.ArgumentParser(description="参数化新站生成与在线开通脚本")
    parser.add_argument("--site", required=True, help="站点标识（如 demo01）")
    parser.add_argument("--name", default="", help="站点中文名称")
    parser.add_argument("--en-name", default="", help="站点英文名称")
    parser.add_argument("--tagline", default="本地独立测试站点", help="站点中文副标题")
    parser.add_argument("--en-tagline", default="Independent Local Test Portal", help="站点英文副标题")
    parser.add_argument("--port", type=int, default=8085, help="宿主机访问端口")
    parser.add_argument("--internal-port", type=int, default=0, help="Nginx 容器监听端口（默认同 --port）")
    parser.add_argument("--modules", default="M01,M02,M09,M11,M14,M15,M16,M17", help="默认启用模块列表")
    parser.add_argument("--primary", default="#2A4B7C", help="品牌主色 HEX")
    parser.add_argument("--hover", default="#1B355B", help="品牌悬停色 HEX")
    parser.add_argument("--header-style", default="accent", choices=["clean", "solid", "accent"])
    parser.add_argument("--db-password", default="", help="数据库账号密码（默认 local_<site>_pw）")
    parser.add_argument("--project", default="", help="既有 Docker Compose 项目名（--provision / --cleanup 必填）")
    parser.add_argument("--provision", action="store_true", help="在既有 Docker 环境内立即建库、拉起并初始化")
    parser.add_argument("--cleanup", action="store_true", help="清理指定临时新站（容器、数据库与生成文件）")
    parser.add_argument("--force", action="store_true", help="覆盖已生成的配置文件")
    args = parser.parse_args()

    site_id = validate_site_id(args.site)
    if not args.name:
        args.name = f"新站 {site_id}"
    internal_port = args.internal_port or args.port
    db_pass = args.db_password or f"local_{site_id}_pw"
    db_name = f"wp_{site_id.replace('-', '_')}"

    site_dir = ROOT / "sites" / site_id
    nginx_conf = ROOT / "deploy" / "nginx" / f"{site_id}.conf"
    sql_file = ROOT / "deploy" / "mariadb-init" / f"site-{site_id}.sql"
    compose_dir = ROOT / "deploy" / "sites"
    compose_override = compose_dir / f"{site_id}.compose.yml"

    if args.cleanup:
        if args.project:
            env = os.environ.copy()
            env["COMPOSE_PROJECT_NAME"] = args.project
            base_cmd = [
                "docker", "compose", "-p", args.project,
                "--project-directory", "deploy",
                "-f", "deploy/docker-compose.yml",
            ]
            # 停止并删除新站 PHP 容器，并将 nginx 恢复为仅含基线配置。
            if compose_override.exists():
                run_cmd(
                    base_cmd + ["-f", str(compose_override.relative_to(ROOT)), "rm", "-sf", f"php-{site_id}"],
                    env=env,
                    check=False,
                )
            run_cmd(base_cmd + ["up", "-d", "--no-build", "--force-recreate", "nginx"], env=env, check=False)
            # 清理数据库与账号
            root_pw = env.get("MARIADB_ROOT_PASSWORD", "local_root_pw")
            drop_sql = f"DROP DATABASE IF EXISTS `{db_name}`; DROP USER IF EXISTS '{db_name}'@'%'; FLUSH PRIVILEGES;\n"
            run_cmd(
                ["docker", "exec", "-i", f"{args.project}-mariadb-1", "mariadb", "-uroot", f"-p{root_pw}"],
                input_text=drop_sql,
                check=False,
            )
            for vol in [f"{args.project}_{site_id}-uploads", f"{args.project}_{site_id}-private"]:
                run_cmd(["docker", "volume", "rm", "-f", vol], check=False)
        for p in [nginx_conf, sql_file, compose_override]:
            if p.exists():
                p.unlink()
        if site_dir.exists():
            shutil.rmtree(site_dir)
        print(json.dumps({"action": "cleanup", "site": site_id, "ok": True}, ensure_ascii=False))
        return

    t0 = time.monotonic()
    generated = []

    site_dir.mkdir(parents=True, exist_ok=True)
    compose_dir.mkdir(parents=True, exist_ok=True)

    targets = [
        (site_dir / "site.yaml", render_site_yaml(args)),
        (site_dir / "home.json", render_home_json(args)),
        (nginx_conf, render_nginx_conf(site_id, internal_port)),
        (sql_file, render_db_sql(site_id, db_pass)),
        (compose_override, render_compose_override(site_id, args.port, internal_port, db_pass)),
    ]
    for path, content in targets:
        if path.exists() and not args.force:
            raise FileExistsError(f"目标文件已存在（使用 --force 覆盖）：{path}")
        path.write_text(content, encoding="utf-8")
        generated.append(str(path.relative_to(ROOT)).replace("\\", "/"))

    result = {
        "action": "generate",
        "site": site_id,
        "name": args.name,
        "port": args.port,
        "generated_files": generated,
        "elapsed_seconds": round(time.monotonic() - t0, 2),
    }

    if args.provision:
        if not args.project:
            raise ValueError("--provision 需要同时传入 --project <compose_project>")
        env = os.environ.copy()
        env["COMPOSE_PROJECT_NAME"] = args.project
        env[f"{site_id.upper().replace('-', '_')}_PORT"] = str(args.port)
        root_pw = env.get("MARIADB_ROOT_PASSWORD", "local_root_pw")

        # 1. 在既有 MariaDB 实例内执行建库与最小权限授权
        run_cmd(
            ["docker", "exec", "-i", f"{args.project}-mariadb-1", "mariadb", "-uroot", f"-p{root_pw}"],
            input_text=sql_file.read_text(encoding="utf-8"),
        )

        # 2. 基于既有同版制品镜像启动新站 PHP-FPM 并重建 Nginx（挂载新站配置与媒体卷）
        compose_cmd = [
            "docker", "compose", "-p", args.project,
            "--project-directory", "deploy",
            "-f", "deploy/docker-compose.yml",
            "-f", str(compose_override.relative_to(ROOT)),
        ]
        run_cmd(compose_cmd + ["up", "-d", "--no-build", f"php-{site_id}", "nginx"], env=env)

        # 3. 执行新站初始化脚本
        run_cmd(
            compose_cmd + ["exec", "-T", "--user", "www-data", f"php-{site_id}", "sh", "/srv/ops/init-site.sh"],
            env=env,
        )

        # 4. 探测首页与登录页 HTTP 200
        home_url = f"http://127.0.0.1:{args.port}/"
        login_url = f"http://127.0.0.1:{args.port}/wp/wp-login.php"
        home_status = wait_http(home_url)
        login_status = wait_http(login_url)

        result.update({
            "action": "provision",
            "project": args.project,
            "home_url": home_url,
            "home_status": home_status,
            "login_status": login_status,
            "elapsed_seconds": round(time.monotonic() - t0, 2),
            "within_30m_target": (time.monotonic() - t0) < 1800,
        })

    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)
