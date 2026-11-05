#!/bin/bash
# JobRadar auth test — JSON fallback path (no DATABASE_URL).
# Tests: signup (claim), signin, /me, redeploy simulation (re-seed + signin re-claim), stats.
set -u
BASE="http://localhost:4001"
FAIL=0

check() {
  local label="$1" cond="$2"
  if eval "$cond"; then echo "PASS: $label"; else echo "FAIL: $label"; FAIL=1; fi
}

echo "--- 1. signup (first user, should claim legacy records) ---"
SIGNUP=$(curl -s -X POST "$BASE/api/auth/signup" -H 'Content-Type: application/json' \
  -d '{"name":"Test User","email":"test@example.com","headline":"Tester","password":"testpass123"}')
echo "$SIGNUP"
TOKEN1=$(echo "$SIGNUP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
CLAIMED=$(echo "$SIGNUP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('claimedLegacy'))")
check "signup returns token" "[ -n \"$TOKEN1\" ]"
check "signup claimedLegacy true" "[ \"$CLAIMED\" = \"True\" ]"

echo "--- 2. records claimed in db.json ---"
CLAIMED_APPS=$(python3 -c "import json; d=json.load(open('data/db.json')); print(sum(1 for a in d['applications'] if a.get('userId')))")
echo "applications with userId: $CLAIMED_APPS"
check "all 342 applications claimed" "[ \"$CLAIMED_APPS\" = \"342\" ]"

echo "--- 3. signin ---"
SIGNIN=$(curl -s -X POST "$BASE/api/auth/signin" -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"testpass123"}')
TOKEN2=$(echo "$SIGNIN" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
check "signin returns token" "[ -n \"$TOKEN2\" ]"

echo "--- 4. /api/auth/me ---"
ME=$(curl -s "$BASE/api/auth/me" -H "Authorization: Bearer $TOKEN2")
echo "$ME"
check "me returns test user" "echo \"$ME\" | grep -q test@example.com"

echo "--- 5. redeploy simulation: re-seed pristine db.json (userId null), then signin ---"
cp /tmp/jobradar-db-pristine.json data/db.json
NULL_APPS=$(python3 -c "import json; d=json.load(open('data/db.json')); print(sum(1 for a in d['applications'] if not a.get('userId')))")
echo "applications with null userId after re-seed: $NULL_APPS"
check "re-seed restored null userIds" "[ \"$NULL_APPS\" = \"342\" ]"
SIGNIN2=$(curl -s -X POST "$BASE/api/auth/signin" -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"testpass123"}')
TOKEN3=$(echo "$SIGNIN2" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
check "signin after re-seed returns token" "[ -n \"$TOKEN3\" ]"
RECLAIMED=$(python3 -c "import json; d=json.load(open('data/db.json')); print(sum(1 for a in d['applications'] if a.get('userId')))")
echo "applications re-claimed after signin: $RECLAIMED"
check "signin re-claimed all 342 applications" "[ \"$RECLAIMED\" = \"342\" ]"

echo "--- 6. stats show the data ---"
STATS=$(curl -s "$BASE/api/stats/summary" -H "Authorization: Bearer $TOKEN3")
echo "$STATS" | head -c 400; echo
TOTAL=$(echo "$STATS" | python3 -c "import sys,json; print(json.load(sys.stdin).get('totalApplications'))")
check "stats totalApplications = 342" "[ \"$TOTAL\" = \"342\" ]"

echo "--- 7. wrong password rejected ---"
BAD=$(curl -s -X POST "$BASE/api/auth/signin" -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"wrongpass"}')
check "wrong password -> 401" "echo \"$BAD\" | grep -q 'Invalid email or password'"

echo "--- 8. duplicate signup rejected ---"
DUP=$(curl -s -X POST "$BASE/api/auth/signup" -H 'Content-Type: application/json' \
  -d '{"name":"Test User","email":"test@example.com","headline":"Tester","password":"testpass123"}')
check "duplicate signup -> 409" "echo \"$DUP\" | grep -q 'already exists'"

echo "--- result ---"
if [ "$FAIL" = "0" ]; then echo "ALL TESTS PASSED"; else echo "SOME TESTS FAILED"; fi
exit $FAIL
