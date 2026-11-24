# JobRadar — Postgres storage migration

## Overview
Render's free disk is ephemeral: every redeploy or idle restart wiped runtime
JSON state. JobRadar now supports Postgres as the durable backing store for
**both** user accounts (`server/src/userStore.ts`) and tracker records
(`server/src/trackerStore.ts` — applications, referrals, and assessments)
whenever `DATABASE_URL` is set, with automatic fallback to `server/data/db.json`
for local development.

## Architecture
- `server/src/userStore.ts`: user storage abstraction.
  - `DATABASE_URL` set → Postgres (table `users`, created on first use).
  - `DATABASE_URL` unset → JSON file DB (`server/data/db.json`) — local dev fallback.
  - SSL: enabled when `PG_SSL=true` or the URL contains `sslmode=require`
    (`rejectUnauthorized: false` for hosted Postgres).
- `server/src/trackerStore.ts`: tracker storage abstraction (applications,
  referrals, and assessments).
  - `DATABASE_URL` set → Postgres tables created on first use and seeded from
    the committed `server/data/db.json` on startup via `syncFromJson()` (only
    runs when the file SHA-1 changes in `tracker_meta`).
  - Sync semantics preserve claimed `userId` ownership, keep statuses that have
    progressed further in the UI than in the ledger file, and never delete
    UI-created rows that exist only in Postgres.
  - `DATABASE_URL` unset → JSON file DB (`server/data/db.json`).
- `server/src/routes/`: modular Express route handlers (`auth.routes.ts`,
  `stats.routes.ts`, `applications.routes.ts`, `referrals.routes.ts`,
  `assessments.routes.ts`, `walkins.routes.ts`, `companies.routes.ts`) backed
  by `userStore` and `trackerStore`.
- `server/package.json`: uses `pg@8` (+ `@types/pg` dev).

## Self-healing claim
The first (owner) account claims unclaimed legacy records (`userId` null). This
runs on signup, on sign-in, and on authenticated tracker/stats reads so that
newly seeded nightly records are automatically claimed by the owner account.
Later accounts never claim legacy records and start empty.

## Keeping `server/data/db.json` tracked (for now)
`server/data/db.json` remains tracked in Git because startup seeding
(`syncFromJson()`) and nightly ledger refreshes still read from it. Once
nightly ingestion writes directly to Postgres, you can uncomment
`server/data/db.json` in `.gitignore` and remove it from Git tracking.

## Deploy (Antideploy / Render)
- Required environment variables:
  - `DATABASE_URL` — Postgres connection string (enables durable `userStore`
    and `trackerStore`).
  - `JWT_SECRET` — fixed random secret (if unset, the server generates an
    ephemeral secret and sessions break on restart).
- First signup on a fresh deployment claims all `null`-`userId` seeded records.
- Verify live: signup → signin → add/edit a record → redeploy → signin again
  (both login and UI-created tracker records persist in Postgres).
