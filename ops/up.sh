#!/usr/bin/env bash
# 启动本地基线（hytcl:8081 / verify:8082 / 邮件捕获:8025）
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f deploy/.env ] || cp deploy/.env.example deploy/.env
docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml ps
