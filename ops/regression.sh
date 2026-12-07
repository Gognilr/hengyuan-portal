#!/usr/bin/env bash
# 统一参数化回归入口（转发至 tests/run_regression.py）。
# 示例：
#   ops/regression.sh --project hengyuan-p11 --hytcl-port 18951 --verify-port 18952 \
#     --hyshjt-port 18953 --sdrlxc-port 18954 --mailpit-port 18927 --up --down --suites static,smoke,p04,p11
set -euo pipefail
cd "$(dirname "$0")/.."

PYTHON_BIN="${PYTHON_BIN:-}"
if [ -z "$PYTHON_BIN" ]; then
  if command -v python3 >/dev/null 2>&1 && python3 --version >/dev/null 2>&1; then
    PYTHON_BIN="python3"
  elif command -v python >/dev/null 2>&1 && python --version >/dev/null 2>&1; then
    PYTHON_BIN="python"
  elif command -v py >/dev/null 2>&1; then
    PYTHON_BIN="py"
  else
    echo "error: python3/python not found" >&2
    exit 1
  fi
fi

exec "$PYTHON_BIN" tests/run_regression.py "$@"
