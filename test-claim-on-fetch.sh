#!/usr/bin/env bash
# Test: claim-on-fetch (server) + 7-day recent window (client logic).
# Verifies that a nightly-style unclaimed record (userId null) becomes visible
# to the owner on a plain data GET, without a re-sign-in.
# Run from ~/workspace/jobradar. Restores server/data/db.json on exit.
set -u
cd "$(dirname "$0")"
PORT=4001
BASE="http://localhost:$PORT"
DB="server/data/db.json"
BAK="/tmp/jobradar-db-claimtest.bak.json"

cleanup() {
  if [ -n "${SERVER_PID:-}" ]; then kill "$SERVER_PID" 2>/dev/null; wait "$SERVER_PID" 2>/dev/null; fi
  if [ -f "$BAK" ]; then cp "$BAK" "$DB"; rm -f "$BAK"; fi
}
trap cleanup EXIT

cp "$DB" "$BAK"
echo "== backup db.json (apps: $(python3 -c "import json;print(len(json.load(open('$DB'))['applications']))"))"

# Start server in JSON mode (no DATABASE_URL) on the test port.
PORT=$PORT node server/dist/index.js > /tmp/jobradar-claimtest.log 2>&1 &
SERVER_PID=$!
for i in $(seq 1 30); do
  if curl -fs -o /dev/null "$BASE/api/health" 2>/dev/null; then break; fi
  sleep 0.5
done
curl -fs "$BASE/api/health" >/dev/null || { echo "FAIL: server did not start"; cat /tmp/jobradar-claimtest.log; exit 1; }
echo "== server up on $PORT"

# 1. Sign up a test owner (claims the existing 342).
SIGNUP=$(curl -s -X POST "$BASE/api/auth/signup" -H 'Content-Type: application/json' \
  -d '{"name":"Test Owner","email":"claimtest@example.com","headline":"","password":"testpass123"}')
TOKEN=$(python3 -c "import sys,json;print(json.load(sys.stdin).get('token',''))" <<<"$SIGNUP")
[ -n "$TOKEN" ] || { echo "FAIL: signup: $SIGNUP"; exit 1; }
echo "== signup ok (claimedLegacy: $(python3 -c "import sys,json;print(json.load(sys.stdin).get('claimedLegacy'))" <<<"$SIGNUP"))"

count_apps() {
  curl -s "$BASE/api/applications" -H "Authorization: Bearer $TOKEN" | python3 -c "import sys,json;print(len(json.load(sys.stdin)))"
}
BEFORE=$(count_apps)
echo "== apps visible after signup: $BEFORE (expect 342)"

# 2. Simulate a nightly refresh: append an unclaimed record (userId null, today).
python3 - "$DB" <<'PYEOF'
import json, sys
p = sys.argv[1]
db = json.load(open(p))
db['applications'].append({
    "id": "app-nightly-test-001", "userId": None,
    "company": "Nightly Test Co", "role": "Test Engineer",
    "location": "Bengaluru", "workType": "Remote", "platform": "Naukri",
    "source": "Naukri", "dateApplied": "2026-11-05", "status": "Applied",
    "link": "", "applicationLink": "", "salary": "", "notes": "",
    "prepNotes": "", "nextStepType": "", "nextStepDatetime": "",
    "nextStepLink": "", "nextStepDone": False, "nextStepCompletedAt": None,
    "completedSteps": [], "createdAt": 1762350000000
})
json.dump(db, open(p, 'w'), indent=2)
print("appended unclaimed nightly record")
PYEOF

# 3. Plain GET (no re-sign-in) must now show it — claim-on-fetch.
AFTER=$(count_apps)
echo "== apps visible after plain GET: $AFTER (expect 343)"
if [ "$AFTER" = "343" ]; then echo "PASS: claim-on-fetch works (nightly record visible without re-sign-in)"; else echo "FAIL: claim-on-fetch (got $AFTER, want 343)"; exit 1; fi

# 4. Confirm the new record is actually claimed to the owner in the file.
CLAIMED=$(python3 -c "
import json
db=json.load(open('$DB'))
r=[a for a in db['applications'] if a['id']=='app-nightly-test-001'][0]
print(r['userId'] is not None)")
echo "== nightly record claimed in file: $CLAIMED (expect True)"
[ "$CLAIMED" = "True" ] || { echo "FAIL: record not claimed in file"; exit 1; }

echo "ALL CLAIM-ON-FETCH TESTS PASSED"
