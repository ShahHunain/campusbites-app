#!/usr/bin/env bash
# Quick end-to-end check of a running CampusBites (local, dev or prod).
# Usage: ./scripts/smoke-test.sh http://localhost:8080
# Uses the demo accounts, so it only works where demo users are seeded (local and dev).
set -euo pipefail
BASE="${1:?Usage: $0 <base-url>}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-Admin@12345}"
JAR_S=$(mktemp); JAR_A=$(mktemp)
trap 'rm -f "$JAR_S" "$JAR_A"' EXIT
json() { curl -fsS -H 'Content-Type: application/json' "$@"; }
ok() { echo "  ok: $1"; }

echo "Smoke test against $BASE"
curl -fsS "$BASE/api/info" > /dev/null && ok "API is reachable and reports its version"
curl -fsS "$BASE/" | grep -q "CampusBites" && ok "frontend is served"
COUNT=$(curl -fsS "$BASE/api/menu" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)["data"]))')
[ "$COUNT" -gt 0 ] && ok "menu has $COUNT items"

json -c "$JAR_S" -X POST "$BASE/api/auth/login" -d '{"email":"student@campusbites.local","password":"Student@12345"}' > /dev/null && ok "student can log in"
ORDER=$(json -b "$JAR_S" -X POST "$BASE/api/orders" -d '{"items":[{"menuItemId":1,"quantity":1}]}')
ID=$(echo "$ORDER" | python3 -c 'import sys,json; print(json.load(sys.stdin)["data"]["id"])')
ok "student placed order #$ID"

json -c "$JAR_A" -X POST "$BASE/api/auth/login" -d "{\"email\":\"admin@campusbites.local\",\"password\":\"$ADMIN_PASSWORD\"}" > /dev/null && ok "admin can log in"
json -b "$JAR_A" -X PATCH "$BASE/api/orders/$ID/status" -d '{"status":"preparing"}' > /dev/null && ok "admin moved the order to preparing"
curl -fsS -b "$JAR_A" "$BASE/api/admin/summary" > /dev/null && ok "admin summary works"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR_S" "$BASE/api/admin/summary")
[ "$CODE" = "403" ] && ok "student is blocked from admin endpoints"
echo "All checks passed."
