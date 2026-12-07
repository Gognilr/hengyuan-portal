#!/usr/bin/env bash
set -euo pipefail
exec python "$(dirname "$0")/site-backup.py" restore "$@"
