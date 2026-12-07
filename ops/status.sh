#!/usr/bin/env bash
# 多站只读巡检入口（P09 / T06b / V12）：
# 汇总三站（hytcl / hyshjt / sdrlxc）容器状态、应用版本/镜像摘要、启用模块、HTTP 健康状态与最近备份摘要。
# 本脚本为纯只读巡检，不修改任何站点数据或配置；停止或退出后三站前端不受影响。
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

exec "$PYTHON_BIN" ops/fleet-status.py "$@"
