#!/bin/bash
# JobRadar auth test — Postgres path (DATABASE_URL set).
# Tests: signup (user lands in Postgres + claim), signin, /me,
# redeploy simulation (re-seed JSON, user survives in Postgres, signin re-claims),
# stats, wrong password, duplicate signup.
set -u
BASE="http://localhost:4002"
FAIL=0

check() {
  local label="$1" cond="$2"
  if eval "$cond"; then echo "PASS: $label"; else echo "FAIL: $label"; FAIL=1; fi
}

echo "--- 1. signup (first user; user -> Postgres, records claimed) ---"
SIGNUP=$(curl -s -X POST "$BASE/api/auth/signup" -H 'Content-Type: application/json' \
  -d '{"name":"Test User","email":"test@example.com","headline":"Tester","password":"testpass123"}')
echo "$SIGNUP"
TOKEN1=$(echo "$SIGNUP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
CLAIMED=$(echo "$SIGNUP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('claimedLegacy'))")
check "signup returns token" "[ -n \"$TOKEN1\" ]"
check "signup claimedLegacy true" "[ \"$CLAIMED\" = \"True\" ]"

echo "--- 2. user row is in Postgres ---"
PG_USERS=$(PGPASSWORD=testpass123 psql -h localhost -U jobradar_test -d jobradar_test -t -A -c "SELECT count(*) FROM users WHERE email='test@example.com';")
echo "users in Postgres with test@example.com: $PG_USERS"
check "user stored in Postgres" "[ \"$PG_USERS\" = \"1\" ]"

echo "--- 3. records claimed in db.json ---"
CLAIMED_APPS=$(python3 -c "import json; d=json.load(open('data/db.json')); print(sum(1 for a in d['applications'] if a.get('userId')))")
echo "applications with userId: $CLAIMED_APPS"
check "all 342 applications claimed" "[ \"$CLAIMED_APPS\" = \"342\" ]"

echo "--- 4. signin + /me ---"
SIGNIN=$(curl -s -X POST "$BASE/api/auth/signin" -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"testpass123"}')
TOKEN2=$(echo "$SIGNIN" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
check "signin returns token" "[ -n \"$TOKEN2\" ]"
ME=$(curl -s "$BASE/api/auth/me" -H "Authorization: Bearer $TOKEN2")
check "me returns test user" "echo \"$ME\" | grep -q test@example.com"

echo "--- 5. REDEPLOY SIMULATION: re-seed pristine db.json (userId null) ---"
cp /tmp/jobradar-db-pristine.json data/db.json
NULL_APPS=$(python3 -c "import json; d=json.load(open('data/db.json')); print(sum(1 for a in d['applications'] if not a.get('userId')))")
echo "applications with null userId after re-seed: $NULL_APPS"
check "re-seed restored null userIds" "[ \"$NULL_APPS\" = \"342\" ]"
PG_USERS_AFTER=$(PGPASSWORD=testpass123 psql -h localhost -U jobradar_test -d jobradar_test -t -A -c "SELECT count(*) FROM users WHERE email='test@example.com';")
check "user SURVIVES re-seed (still in Postgres)" "[ \"$PG_USERS_AFTER\" = \"1\" ]"

echo "--- 6. signin after re-seed (self-healing re-claim) ---"
SIGNIN2=$(curl -s -X POST "$BASE/api/auth/signin" -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"testpass123"}')
TOKEN3=$(echo "$SIGNIN2" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
check "signin after re-seed returns token" "[ -n \"$TOKEN3\" ]"
RECLAIMED=$(python3 -c "import json; d=json.load(open('data/db.json')); print(sum(1 for a in d['applications'] if a.get('userId')))")
echo "applications re-claimed after signin: $RECLAIMED"
check "signin re-claimed all 342 applications" "[ \"$RECLAIMED\" = \"342\" ]"

echo "--- 7. stats show the data ---"
STATS=$(curl -s "$BASE/api/stats/summary" -H "Authorization: Bearer $TOKEN3")
TOTAL=$(echo "$STATS" | python3 -c "import sys,json; print(json.load(sys.stdin).get('totalApplications'))")
echo "totalApplications: $TOTAL"
check "stats totalApplications = 342" "[ \"$TOTAL\" = \"342\" ]"

echo "--- 8. wrong password + duplicate signup ---"
BAD=$(curl -s -X POST "$BASE/api/auth/signin" -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"wrongpass"}')
check "wrong password -> 401" "echo \"$BAD\" | grep -q 'Invalid email or password'"
DUP=$(curl -s -X POST "$BASE/api/auth/signup" -H 'Content-Type: application/json' \
  -d '{"name":"Test User","email":"test@example.com","headline":"Tester","password":"testpass123"}')
check "duplicate signup -> 409" "echo \"$DUP\" | grep -q 'already exists'"

echo "--- 9. second user starts empty (no claim) ---"
SIGNUP2=$(curl -s -X POST "$BASE/api/auth/signup" -H 'Content-Type: application/json' \
  -d '{"name":"Second User","email":"second@example.com","headline":"Second","password":"testpass123"}')
TOKEN4=$(echo "$SIGNUP2" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
CLAIMED2=$(echo "$SIGNUP2" | python3 -c "import sys,json; print(json.load(sys.stdin).get('claimedLegacy'))")
check "second signup returns token" "[ -n \"$TOKEN4\" ]"
check "second signup claimedLegacy false" "[ \"$CLAIMED2\" = \"False\" ]"
STATS2=$(curl -s "$BASE/api/stats/summary" -H "Authorization: Bearer $TOKEN4")
TOTAL2=$(echo "$STATS2" | python3 -c "import sys,json; print(json.load(sys.stdin).get('totalApplications'))")
echo "second user totalApplications: $TOTAL2"
check "second user sees 0 applications" "[ \"$TOTAL2\" = \"0\" ]"

echo "--- result ---"
if [ "$FAIL" = "0" ]; then echo "ALL POSTGRES TESTS PASSED"; else echo "SOME TESTS FAILED"; fi
exit $FAIL
