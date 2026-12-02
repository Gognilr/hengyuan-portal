#!/usr/bin/env bash
# 巡检：容器状态 + 两站 HTTP 可达性（只读）
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose -f deploy/docker-compose.yml ps
for u in http://localhost:8081 http://localhost:8082; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$u" || echo 000)
  echo "$u -> $code"
done
