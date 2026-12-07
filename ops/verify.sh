#!/usr/bin/env bash
# 本地多站连通性自检。完整隔离验收见 tests/p01_isolation.py 与 tests/p08_multisite_modules.cjs。
set -u
cd "$(dirname "$0")/.."
fail=0
check() { # name url expect_substr
  if body=$(curl -fsS --max-time 10 "$2") && grep -qF "$3" <<< "$body"; then
    echo "OK  $1"
  else
    echo "FAIL $1 ($2)"
    fail=1
  fi
}
check_site() {
  local origin="http://127.0.0.1:$2"
  check "$1 首页" "$origin/" "/app/themes/group-theme/assets/site.css"
  check "$1 登录页" "$origin/wp/wp-login.php" "user_login"
  check "$1 编辑器脚本" "$origin/app/plugins/group-core/assets/blocks.js" "registerBlockType"
}
check_site hytcl  "${HYTCL_PORT:-8081}"
check_site verify "${VERIFY_PORT:-8082}"
check_site hyshjt "${HYSHJT_PORT:-8083}"
check_site sdrlxc "${SDRLXC_PORT:-8084}"
check "邮件捕获" "http://127.0.0.1:${MAILPIT_PORT:-8025}/" "Mailpit"
exit $fail
