# JobRadar — Full-Stack Job Hunt Command Center

Personal full-stack job-application, assessment deadline, and referral command center built for **K. Sasikumar Yadav** (Fresher Full-Stack Developer — React, Django, Node.js — Bengaluru, India).

---

## 1. Architecture & Tech Stack

- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS + Lucide Icons (`client/`)
- **Backend:** Node.js + Express + TypeScript (`server/`)
- **Persistent Database:** Server-side JSON file store (`server/data/db.json`) managed by `server/src/db.ts`.
  - The server database is the single source of truth.
  - Browser `localStorage` is used strictly as a read-through offline/preview cache and never as the primary database.
- **Zero Sample Data:** All fictional sample entries (Cred, Infosys, Razorpay, Postman, Swiggy, Zerodha, and sample deadlines/referrals) have been permanently deleted. The database ships with a clean empty state (`[]`) ready to ingest your real JSON export via `POST /api/import` or the **Import JSON** modal.

---

## 2. Quick Start (Two Commands Max)

From the root `jobradar/` directory, run:

```bash
npm run setup
npm run dev
```

- `npm run setup` installs root, backend (`server/`), and frontend (`client/`) dependencies.
- `npm run dev` concurrently starts:
  - **Express TypeScript REST API** on `http://localhost:4000`
  - **Vite React + TypeScript Frontend** on `http://localhost:5173` (with `/api` proxied to `http://localhost:4000`)

---

## 3. Defined REST API Endpoints

| Category | HTTP Method | Endpoint | Purpose |
| :--- | :--- | :--- | :--- |
| **Applications CRUD** | `GET` | `/api/applications` | List applications; supports `?search=`, `?status=`, `?platform=`, `?workType=`, `?dateFrom=YYYY-MM-DD`, `?dateTo=YYYY-MM-DD`, `?sort=newest\|oldest\|company` |
| **Applications CRUD** | `POST` | `/api/applications` | Create a new real job application |
| **Applications CRUD** | `PUT` | `/api/applications/:id` | Update an existing application (fields, prep notes, optional nextStep deadline) |
| **Applications CRUD** | `PATCH` | `/api/applications/:id/status` | One-click pipeline stage transition (`Applied → Assessment → Interview → Offer`, or `Rejected / Withdrawn`) |
| **Applications CRUD** | `DELETE` | `/api/applications/:id` | Delete an application |
| **Referrals CRUD** | `GET` | `/api/referrals` | List all referral contacts |
| **Referrals CRUD** | `POST` | `/api/referrals` | Create a new referral contact |
| **Referrals CRUD** | `PUT` | `/api/referrals/:id` | Update a referral contact |
| **Referrals CRUD** | `PATCH` | `/api/referrals/:id/stage` | One-click stage change (`Invited → Accepted → Referred → HR Contacted → Closed`) or log a follow-up nudge |
| **Referrals CRUD** | `DELETE` | `/api/referrals/:id` | Delete a referral contact |
| **Assessments / Deadlines CRUD** | `GET` | `/api/assessments` | List standalone assessments, take-home deadlines, and interviews |
| **Assessments / Deadlines CRUD** | `POST` | `/api/assessments` | Create a timed assessment, take-home, or interview deadline |
| **Assessments / Deadlines CRUD** | `PUT` | `/api/assessments/:id` | Update an assessment/deadline |
| **Assessments / Deadlines CRUD** | `PATCH` | `/api/assessments/:id/done` | Mark an assessment/deadline as Done or Reopen |
| **Assessments / Deadlines CRUD** | `DELETE` | `/api/assessments/:id` | Delete an assessment/deadline |
| **Stats / Weekly Summary** | `GET` | `/api/stats/summary` | Compute top KPIs, response rate, Follow-up Radar count, and the **This Week** summary card from the server DB |
| **Bulk Import & Export** | `POST` | `/api/import` | Bulk-merge real applications, referrals, and assessments with duplicate detection and added-vs-skipped report |
| **Bulk Import & Export** | `GET` | `/api/export` | Export the entire server database (`applications`, `referrals`, `assessments`) as JSON |

---

## 4. Seed & Import JSON Schema

Paste your real export in this exact JSON shape into the **Import JSON** modal (or `POST /api/import`), or share it in chat so we can pre-seed `server/data/db.json` for you:

```json
{
  "applications": [
    {
      "company": "string (required)",
      "role": "string (required)",
      "location": "string (optional, default: 'Bengaluru')",
      "workType": "On-site | Hybrid | Remote (optional, default: 'On-site')",
      "platform": "Naukri | Indeed | LinkedIn | Referral | Company site | Instahyre | Wellfound | Other",
      "dateApplied": "YYYY-MM-DD (required)",
      "status": "Applied | Assessment | Interview | Offer | Rejected | Withdrawn",
      "link": "https://... (optional)",
      "salary": "string (optional)",
      "notes": "string (optional)",
      "prepNotes": "string (optional)"
    }
  ],
  "referrals": [
    {
      "name": "string (required)",
      "company": "string (required)",
      "role": "string (required)",
      "stage": "Invited | Accepted | Referred | HR Contacted | Closed",
      "dateLastContact": "YYYY-MM-DD (optional, defaults to today)",
      "contactLink": "https://... (optional)",
      "notes": "string (optional)"
    }
  ],
  "assessments": [
    {
      "title": "string (required)",
      "company": "string (required)",
      "deadline": "YYYY-MM-DDTHH:mm (required, local time)",
      "type": "Assessment | Take-home | Interview | Follow-up",
      "link": "https://... (optional)",
      "done": false
    }
  ]
}
```

> **Note:** `POST /api/import` also accepts a top-level JSON array `[...]` of application objects directly. Duplicate detection checks `company + role + dateApplied` (case-insensitive) so genuinely different roles at the same company on the same date are preserved.

---

## 5. What Changed vs. the Single-File HTML Version

1. **Full-Stack React + TypeScript + Express Architecture:** Replaced the single-file vanilla JS HTML page with a Vite + React + TypeScript frontend (`client/`) and a Node.js + Express + TypeScript backend (`server/`).
2. **Server-Side Persistent JSON Database:** Moved the source of truth from browser `localStorage` to `server/data/db.json` accessed through 18 REST API endpoints (`localStorage` is now strictly a read-through cache).
3. **Zero Sample Data:** Removed all fictional sample entries (`Cred`, `Infosys`, `Razorpay`, `Postman`, `Swiggy`, `Zerodha`) and the sample banner. The app boots in a clean empty state ready for real data import.
4. **First-Class Assessments & Deadlines Resource:** Added dedicated `/api/assessments` CRUD endpoints and a "+ Add Deadline" modal so assessments, take-homes, and interviews can be created standalone or via seed JSON in addition to per-application next steps.
5. **Expanded Filtering:** Added filters by **Platform** (`Naukri`, `Indeed`, `LinkedIn`, `Referral`, `Company site`, `Instahyre`, `Wellfound`, `Other`), **Status**, **Work Type**, and **Date Applied Range** (`dateFrom` / `dateTo`), alongside live search by company and role.

---

## 6. Accounts & Multi-User

JobRadar supports multiple accounts. Sign up from the sign-in screen with a
name, email and password (minimum 8 characters). Passwords are stored only as
bcrypt hashes; sessions are JWTs valid for 30 days.

- Every account sees only its own applications, referrals and deadlines.
  Lists, stats, export and import are all scoped to the signed-in account.
- The FIRST account ever created claims any existing unclaimed records in
  `server/data/db.json` — so the original owner's data moves to their account
  and every later account starts empty.
- Set `JWT_SECRET` in production (for example as a Render environment
  variable). Without it the server uses a generated secret and sessions do
  not survive restarts.

Auth endpoints: `POST /api/auth/signup`, `POST /api/auth/signin`,
`GET /api/auth/me` (Bearer token). All other `/api/*` endpoints require the
`Authorization: Bearer <token>` header and return `401` without it.
