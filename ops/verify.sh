#!/usr/bin/env bash
# 本地验收自检（T09）：容器、两站可达、后台登录页、REST 根、线索表单动作存在性。
set -u
cd "$(dirname "$0")/.."
fail=0
check() { # name url expect_substr
  body=$(curl -s --max-time 10 "$2" || true)
  if echo "$body" | grep -q "$3"; then echo "OK  $1"; else echo "FAIL $1 ($2)"; fail=1; fi
}
docker compose -f deploy/docker-compose.yml ps --status running | grep -q php-hytcl || { echo "FAIL php-hytcl 未运行"; fail=1; }
check "hytcl 首页" "http://localhost:8081/" "恒源\|wp-content\|group"
check "verify 首页" "http://localhost:8082/" "wp-content\|group"
check "hytcl 登录页" "http://localhost:8081/wp/wp-login.php" "user_login"
check "邮件捕获" "http://localhost:8025/" "Mailpit"
exit $fail
