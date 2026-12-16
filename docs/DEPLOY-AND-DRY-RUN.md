# PESU Club Portal — \$0/Month Deployment & Jan 2–3 Dry-Run Guide

## 1. Environment Variables (Vercel Hobby & Local `.env.local`)

Copy `.env.example` and populate the 3 Dashboard secrets in `.env.local` (locally) and in **Vercel Project Settings -> Environment Variables**:

| Variable | Source | Required For |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project Settings -> API (`https://tycrlmdzacghvdjzhkyr.supabase.co`) | Auth + Client/SSR |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase Project Settings -> API | Auth + Client/SSR |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Project Settings -> API (`service_role` secret) | Zero-email signup confirmation, Admin resets, DPDP auth cleanup, seed |
| `DATABASE_POOL_URL` | Supabase Database -> Connection Pooling (Transaction Pooler, port `6543`) | App runtime (`postgres.js`, `prepare: false`) |
| `DATABASE_DIRECT_URL` | Supabase Database -> Direct / Session URI | Migrations & Postgres RLS integration tests |
| `IMPERSONATION_SECRET` | Random `>= 32` hex chars | HMAC-signed Super-Admin impersonation cookie |
| `QUESTION_SEED_SECRET` | Random `>= 16` hex chars | Deterministic HMAC-SHA256 interview question draws |

## 2. Supabase Auth & Storage Checklist

1. **Auth -> Providers -> Email:** Enable Email provider; keep **"Confirm email"** disabled (zero-email zero-cost architecture uses `email_confirm: true` via Admin client).
2. **Auth -> URL Configuration:** Add your Vercel production URL (`https://<your-app>.vercel.app/**`) to Redirect URLs and Site URL.
3. **Seed Platform Super-Admin & Demo Data:**
   ```powershell
   npm run db:seed
   ```
4. **Run Live Postgres RLS Integration Suite (all 6 isolation tests):**
   ```powershell
   $env:REQUIRE_RLS_DB = "1"; npm run test:rls
   ```
5. **Verify `/api/health`:** Confirm `GET /api/health` returns `200 OK` with `{ "ok": true, "db": "connected" }`.

## 3. GitHub Actions Secrets (`$0` CI + Keepalive)

- Repository -> Settings -> Secrets and variables -> Actions:
  - `DATABASE_DIRECT_URL` (enables the live RLS integration suite in [ci.yml](file:///.github/workflows/ci.yml))
  - `APP_HEALTH_URL` (e.g. `https://<your-app>.vercel.app/api/health`, pinged every 4 days by [keepalive.yml](file:///.github/workflows/keepalive.yml) to prevent Supabase Free pause after 7 days of inactivity)

---

## 4. Jan 2–3 Dress Rehearsal Script (End-to-End Dry Run)

1. **Accounts & Onboarding (`/signup`, `/admin`, `/club/[slug]/wizard`):**
   - Sign up as Head (`PES1UG24CS001`, RR), Domain Lead (`PES1UG24CS002`, RR), Interviewer (`PES1UG24EC003`, EC), and Student Applicant (`PES1UG24CS004`, RR).
   - Super-Admin creates official club in `/admin`; Head completes the 5-Step Setup Wizard, adds domains (`Engineering`, `Design`), sets WCAG-checked accent color, and uploads WebP-compressed logo/banner.
2. **Drive, Form Builder & Question Bank (`/club/[slug]/drives`, `/question-bank`):**
   - Domain Lead seeds >= 6 domain questions (`EASY`, `MEDIUM`, `HARD`) with reference answers and tags.
   - Head creates a drive (`OPEN`, `PICK_ONE`, Anonymous R1 enabled), adds positions, edits form fields (`URL` resume + `PARAGRAPH` + `MCQ`), configures R1 + R2 pipelines, assigns Evaluators, and publishes.
3. **Student Application (`/c/[slug]/drives/[driveSlug]/apply`):**
   - Student applies before deadline (testing eligibility checks, draft persistence, and DPDP consent).
   - Verify active-applicant COI: if a club member applies to the drive, confirm they are blocked from `/question-bank`, `/interviews`, and `/applicants` for that drive.
4. **Slot Allotment & 50/50 Live Cockpit (`/club/[slug]/interviews`):**
   - Interviewer allots a Jitsi slot (confirm double-booking the same interviewer or student returns a clean `23P01` conflict banner).
   - Student verifies slot on `/dashboard` and tests `Unavailable — Request New Slot`.
   - Panelists open 50/50 Cockpit, draw deterministic question set (confirm reload keeps identical seed/snapshot; test `Regenerate Set` with reason), submit blind scorecards (confirm teammate score stays hidden until submitted).
5. **Leaderboard, Offers & Member Conversion (`/drives/[driveId]/applicants`, `/dashboard`):**
   - Lead opens Leaderboard, tests deterministic ranking & manual tie-break, bulk-issues `OFFER` (with future expiry), and verifies CSV download (`/api/export/csv`) escapes `=`, `+`, `-`, `@` payloads while pure Interviewer (`rank = 40`) receives `403`.
   - Student clicks `Accept Offer` on `/dashboard`; verify sibling `PICK_ONE` offer is auto-declined and candidate appears in `/club/[slug]/members` with assigned domain & role.
6. **DPDP Compliance (`/dashboard/privacy`, `/admin` DPDP Retention tab):**
   - Student downloads JSON export from `/dashboard/privacy` and tests account anonymization (`DELETE`) on a disposable test user.
   - Confirm `audit_logs` records exports, regenerations, score reopens, tie-breaks, offer conversions, and DPDP actions.
