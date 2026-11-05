# JobRadar — Postgres users migration (2026-11-05)

## Why
Render's free disk is ephemeral: every redeploy/idle restart wiped the runtime
account (users lived in the JSON file). The fix moves ONLY user accounts to
Postgres (durable). Applications, referrals and assessments stay in the JSON
file, which is seeded from the repo on deploy and refreshed nightly from the
ledger — so the data flow is unchanged.

## What changed
- `server/src/userStore.ts` (new): user storage abstraction.
  - `DATABASE_URL` set → Postgres (table `users`, created on first use).
  - `DATABASE_URL` unset → JSON file DB (local dev, Render) — existing behaviour.
  - SSL: on when `PG_SSL=true` or the URL contains `sslmode=require`
    (rejectUnauthorized false, for hosted Postgres).
- `server/src/index.ts`: signup / signin / `/api/auth/me` now use the
  userStore (async, with 500 on store failure). All other routes unchanged.
- `server/package.json`: added `pg@8` (+ `@types/pg` dev).

## Self-healing claim
The first (owner) account claims unclaimed legacy records (userId null) in
the JSON file. This now runs on signup AND on sign-in, because a redeploy
re-seeds the JSON file with userId null — on the Postgres path the owner
re-claims the records on the next sign-in instead of seeing an empty tracker.
Later accounts never claim (they start empty).

## Verified (local, 2026-11-05)
- Build: `npm run build` clean (server tsc + client tsc + vite).
- JSON path: signup claims all 342 applications, signin + /me work, wrong
  password 401, duplicate signup 409. Re-seed wipes the JSON user (expected —
  that is the Render behaviour the Postgres move fixes); the Postgres path is
  what survives a redeploy.
- Postgres path: tested locally against a real Postgres (see test log).
  Signup → signin → re-seed JSON (userId null) → signin re-claims all 342 →
  stats show 342. Login survives a redeploy.

## Deploy (Antideploy)
- Env vars on the deploy POST (JSON `env` field — .env files in the tar are
  only DETECTED, never applied):
  - `DATABASE_URL` — injected automatically by Antideploy when the code uses
    Postgres (verify it is set after deploy; if not, add the Postgres addon
    in the dashboard).
  - `JWT_SECRET` — MUST be set (a fixed random value). If unset the server
    generates an ephemeral secret and sessions break on restart.
- First signup on the live app claims all null-userId records.
- Verify live: signup → signin → redeploy → signin again (login persists,
  tracker still shows the data).

## Known limitation (pre-existing, not introduced here)
Records added through the UI at runtime live only in the runtime JSON file
and are lost on redeploy unless the nightly refresh has already synced them
back to the repo. The ledger (source of truth) is refreshed nightly, so the
tracker data survives; only UI-added records are at risk. Moving the whole
data model to Postgres is a later step if the user wants it.
