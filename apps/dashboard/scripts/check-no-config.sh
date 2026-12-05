#!/usr/bin/env bash
# The dashboard must build and serve with no world config: Vercel builds before its env vars are right, and a
# missing config must show the "Configuration missing" page, never fail the build. Run: pnpm --filter @recourse/dashboard check:no-config
set -euo pipefail
cd "$(dirname "$0")/.."
export RECOURSE_WORLD_JSON="" RECOURSE_WORLD_FILE=/nonexistent/world.json
pnpm exec next build
PORT=3917
node_modules/.bin/next start -p "$PORT" >/dev/null 2>&1 &
trap 'kill $! 2>/dev/null' EXIT
for _ in $(seq 60); do curl -sf "localhost:$PORT/how" >/dev/null && break; sleep 1; done
for page in / /agents /sybil /feed /pnl; do
  body=$(curl -s -w '\n%{http_code}' "localhost:$PORT$page")
  [[ ${body##*$'\n'} == 200 && $body == *"Configuration missing"* ]] || { echo "FAIL $page"; exit 1; }
  echo "ok $page: Configuration missing, 200"
done
code=$(curl -s -o /dev/null -w '%{http_code}' "localhost:$PORT/how"); [[ $code == 200 ]] || { echo "FAIL /how $code"; exit 1; }
code=$(curl -s -o /dev/null -w '%{http_code}' "localhost:$PORT/town/data"); [[ $code == 503 ]] || { echo "FAIL /town/data $code"; exit 1; }
code=$(curl -s -o /dev/null -w '%{http_code}' "localhost:$PORT/no-such-page"); [[ $code == 404 ]] || { echo "FAIL 404 page $code"; exit 1; }
code=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "localhost:$PORT/town?replay=12"); [[ $code == "307 http://localhost:$PORT/?replay=12" ]] || { echo "FAIL /town redirect $code"; exit 1; }
echo "ok /how 200, /town/data 503, /town redirects home with its query, unknown page 404"
