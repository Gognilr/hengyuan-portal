#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
MSYS_NO_PATHCONV=1 docker compose --project-directory deploy -f deploy/docker-compose.yml down "$@"
