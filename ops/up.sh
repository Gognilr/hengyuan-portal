#!/usr/bin/env bash
# 启动本地多站基线（hytcl:8081 / verify:8082 / hyshjt:8083 / sdrlxc:8084 / 邮件捕获:8025）
set -euo pipefail
cd "$(dirname "$0")/.."
compose() {
    # Git Bash must pass the container's /srv path to Docker unchanged.
    MSYS_NO_PATHCONV=1 docker compose --project-directory deploy -f deploy/docker-compose.yml "$@"
}
compose up -d --build --wait
SITES_LIST="${SITES:-hytcl verify hyshjt sdrlxc}"
for site in $SITES_LIST; do
    compose exec -T --user www-data "php-$site" sh /srv/ops/init-site.sh
done
compose ps
