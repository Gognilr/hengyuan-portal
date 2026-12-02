#!/usr/bin/env bash
# 单站备份占位实现：数据库导出 + 上传卷打包，产物带校验和（完整恢复演练在 T09 按 07 执行）
set -euo pipefail
cd "$(dirname "$0")/.."
SITE="${1:?用法: ops/backup.sh hytcl|verify}"
STAMP=$(date +%Y%m%d-%H%M%S)
OUT="backups/$SITE-$STAMP"
mkdir -p "$OUT"
docker compose -f deploy/docker-compose.yml exec -T mariadb \
  mariadb-dump -uroot -p"${MARIADB_ROOT_PASSWORD:-local_root_pw}" "wp_$SITE" > "$OUT/db.sql"
docker run --rm -v "hengyuan-portal_${SITE}-uploads:/data:ro" -v "$PWD/$OUT:/out" alpine \
  tar czf "/out/uploads.tar.gz" -C /data .
( cd "$OUT" && sha256sum * > SHA256SUMS )
echo "备份完成: $OUT"
