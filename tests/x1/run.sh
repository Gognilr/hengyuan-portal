#!/usr/bin/env bash
# From repository root: bash tests/x1/run.sh
# Optional: X1_CHROMIUM, X1_SCREENSHOTS=1, X1_ARTIFACTS=<new output directory>.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d "${TMPDIR:-/tmp}/hy-x1-XXXXXXXX")
chmod 700 "$work"
# The fixture's own checks require a private subdirectory of the OS temporary directory.
port=$(node -e "const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
origin="http://127.0.0.1:$port"
export CIRCLE_NODE_TOTAL="${CIRCLE_NODE_TOTAL:-2}"
export PORTAL_PROFILE=demo PORTAL_BUILDER_V1=1 NODE_ENV=development DATABASE_URI="file:$work/hengyuan-demo.sqlite" PORTAL_DEMO_DIR="$work" PORTAL_MEDIA_DIR="$work/media"
export PAYLOAD_SECRET="$(node -e "console.log(require('node:crypto').randomBytes(40).toString('hex'))")" NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_APP_URL="$origin"
# Only a fresh dedicated artifact output may persist. Never copy test DB, cookie, password or receipt secret.
output="${X1_ARTIFACTS:-$work/evidence}"; mkdir -m 700 "$output"
server=''
cleanup(){ if [[ -n "$server" ]];then kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true;fi
  case "$work" in "${TMPDIR:-/tmp}"/hy-x1-*) rm -rf -- "$work";; esac; }
trap cleanup EXIT
node --import tsx --test tests/x1/materials.test.ts
node --import tsx tests/x1/fixture.ts "$work"
# Build from this checkout on every acceptance run; never trust an earlier SHA's .next.
NODE_ENV=production node node_modules/next/dist/bin/next build
export NODE_ENV=production
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$port" > "$work/next.log" 2>&1 &
server=$!
for _ in $(seq 1 120);do if grep -q 'Ready in' "$work/next.log";then break;fi; kill -0 "$server"; sleep 1;done
grep -q 'Ready in' "$work/next.log"
export X1_VERIFY_CLAIM=1 X1_VERIFY_SELECTION=1
python tests/x1/dashboard.py "$origin" "$work" "$output"
for group in 'en/1440/100' 'zh/390/100' 'en/390/200' 'zh/390/200'; do
  X1_CASE="$group" python tests/x1/browser.py "$origin" "$work" "$output"
done
# Do not forward the server log. Report only its actual adapter-open token.
if [[ "${PORTAL_SQLITE_TRANSPORT:-}" == node ]] &&
   grep -Fq 'PORTAL_SQLITE_TRANSPORT_READY' "$work/next.log"; then
  printf '%s\n' E12_NATIVE_X1_HTTP_DRIVER_READY
fi
