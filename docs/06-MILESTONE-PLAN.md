# Milestone Plan & Acceptance Criteria
## PES University Club Management & Recruitment Portal

- **Version:** 1.0
- **Date:** 2026-12-15
- **Hard Launch Target:** Before January 4, 2027 (Phase 1A — 6 Milestones + 2-day dry-run buffer)
- **Operating Protocol:** Build strictly milestone by milestone. After each milestone, deliver a walkthrough + automated test report and wait for explicit go-ahead before starting the next milestone.

---

## Timeline Overview (Dec 15, 2026 -> Jan 4, 2027)

```mermaid
flowchart LR
    M1["M1: Foundation,\nSchema, Auth & RLS\n(Dec 15–17)"] --> M2["M2: Super-Admin,\n5-Step Wizard & RBAC\n(Dec 18–20)"]
    M2 --> M3["M3: Drives, Form\nBuilder & Apply Flow\n(Dec 21–23)"]
    M3 --> M4["M4: Question Bank,\nSlots & Live Cockpit\n(Dec 24–26)"]
    M4 --> M5["M5: Leaderboard,\nOffers & Exports\n(Dec 27–29)"]
    M5 --> M6["M6: DPDP, RLS Suite,\nDeploy & Dry-Run\n(Dec 30–Jan 3)"]
```

---

## Milestone 1 — Foundation, Schema, Auth, RLS & Seed (Days 1–3 · Dec 15–17)

### Deliverables
- Scaffold Next.js 15 (App Router, strict TypeScript), Tailwind CSS v4, shadcn/ui, `lucide-react`, `next-themes`, Zod, Drizzle ORM (`postgres.js`), `@supabase/ssr`, and Vitest.
- Implement Drizzle schema for all **23 Phase 1A tables** (`src/db/schema/*`) + raw SQL migration (`src/db/sql/*`) enabling:
  - `btree_gist` extension + `interview_slots` interviewer/candidate exclusion constraints
  - `private.*` `SECURITY DEFINER` RLS helper functions & RLS policies on every tenant table
  - Last-Co-Head invariant trigger & append-only `audit_logs` grants
- Implement dual DB handles (`withUserContext()` over Supavisor `:6543` with `prepare: false` + narrowly scoped `dbAdmin`).
- Build Email + Password Auth (`/signup`, `/login`, confirmation OFF) with required unique uppercase PESU SRN validation, Campus/Branch/Semester/Phone profile fields, DPDP consent timestamp, and Postgres `rate_limit_buckets` throttling.
- Build Global App Shell (desktop-first top bar, Dark Mode toggle, `/api/health` keep-alive endpoint).
- Add idempotent DB seed script (1 Super-Admin, 2 sample PESU clubs with 9 preset roles each, domains, and sample students).

### Acceptance Criteria & Verification Gate
- [ ] `npm run typecheck`, `npm run lint`, and `npm run build` pass with zero errors.
- [ ] New student can sign up with valid SRN; duplicate SRN or malformed SRN is rejected server-side.
- [ ] `withUserContext()` executes queries as Postgres `authenticated` role with `request.jwt.claim.sub` active (verified in test).
- [ ] Unit tests pass for SRN regex, `https://`-only URL validator, UUIDv7 monotonicity, WCAG contrast helper, and rate limiter.

---

## Milestone 2 — Super-Admin Console, Impersonation, 5-Step Club Wizard & Members (Days 4–6 · Dec 18–20)

### Deliverables
- **Super-Admin Console (`/admin`):**
  - Club CRUD (creates club, seeds 9 preset roles, assigns initial Co-Head by SRN/email), Suspend/Reactivate, Emergency Co-Head Override.
  - User search, Ban/Unban, 1-Click Manual Password Reset (Supabase Admin API, audit-logged).
  - Global filterable Audit Log viewer displaying dual-actor impersonation badges.
  - **Guarded Impersonation:** HMAC-signed 30-min cookie, non-dismissible red banner across all routes, blocks impersonating Super-Admins/banned users, downgrades permissions to target user, hard-blocks password change / DPDP delete / ownership transfer while impersonating.
- **5-Step Club Setup Wizard (`/club/[slug]/wizard`):** Basics, Story/Vision, Media (client-side `<canvas>` WebP compression `<=500 KB` logo / `<=800 KB` banner + server magic-byte/size check into Supabase Storage `club-assets`), Domains & validated Socials, Accent Color picker w/ live preview & WCAG contrast check.
- **Public Discovery & Announcements:** `/clubs` directory (search, campus, category, open drives filter), `/c/[slug]` branded club page, and Public vs Members-Only Club Announcements feed.
- **Member Directory & RBAC (`/club/[slug]/members`):** Add member by SRN/email, assign/revoke multiple roles with strict rank ceiling & domain scope, `ACTIVE`/`INACTIVE`/`ALUMNI`/`REMOVED` transitions, Co-Head promotion (password confirm), and atomic Ownership Transfer.

### Acceptance Criteria & Verification Gate
- [ ] Super-Admin creates a club -> assigned Co-Head completes all 5 wizard steps with compressed images -> club renders publicly at `/c/[slug]` with WCAG-safe accent contrast.
- [ ] Impersonating a student renders the sticky red banner, strips Super-Admin access, blocks password/DPDP/ownership routes (`403`), and records dual-actor `audit_logs`.
- [ ] Vice-Head (`80`) receives `403` attempting to modify a Co-Head (`100`) or another Vice-Head (`80`).
- [ ] Last remaining Co-Head is blocked by both UI and Postgres trigger from stepping down without transferring ownership.
- [ ] Unit tests pass for RBAC additive union, domain scoping, and anti-escalation rules.

---

## Milestone 3 — Drives, Drag-and-Drop Form Builder & Application Flow (Days 7–9 · Dec 21–23)

### Deliverables
- **Drive & Position Management (`/club/[slug]/drives`):** Create/edit/publish/close/archive drives, **1-Click Duplicate Drive & Form**, max roles per applicant (default `2`), `dual_role_offer_policy` (`PICK_ONE` | `ALLOW_MULTIPLE`), anonymous R1 toggle, positions with seats, target role, and hard eligibility rules (Campus, Branch, Semester + "Open to all").
- **2-Pane Drag-and-Drop Form Builder (`@dnd-kit`):** Common Questions + per-role sections, all 8 field types (`SHORT_TEXT`, `PARAGRAPH`, `MCQ`, `CHECKBOXES`, `DROPDOWN`, `URL`, `DATETIME`, `LINEAR_SCALE`), required & validation settings, drag-and-drop reorder.
- **Per-Role Round Pipelines:** Drive default template cloned to each position & customizable per role (`ASYNC_FORM`, `ONLINE`, `OFFLINE`, default venue/Meet link, assigned evaluators).
- **Student Application Flow (`/c/[slug]/drives/[driveSlug]/apply`):** Hard eligibility blocking, dynamic per-role sections, `https://` resume/portfolio validation, localStorage + server draft autosave, edit-before-deadline (locked after deadline or once past R1), Lead deadline extension & per-user late override.
- **Student Dashboard (`/dashboard`):** Application cards with live stage stepper + in-app notifications inbox & unread badge.

### Acceptance Criteria & Verification Gate
- [ ] Domain Lead creates a drive with 2 positions, builds Common + role-specific fields via drag-and-drop, duplicates the drive cleanly, and publishes it.
- [ ] Ineligible student is hard-blocked on both UI and Server Action; eligible student saves draft, submits up to `max_roles`, edits before deadline, and is blocked after deadline unless granted a late override.
- [ ] Club member who submits an application to their own club's drive immediately gets `403` accessing that drive's admin/applicant views (`DEC-028`).
- [ ] Unit tests pass for eligibility engine, form answer Zod validator, and deadline/lock state machine.

---

## Milestone 4 — Question Bank, Seeded Draw Engine, Slot Allotment & Live Cockpit (Days 10–12 · Dec 24–26)

### Deliverables
- **Domain Question Bank (`/club/[slug]/question-bank`):** CRUD for prompts, hidden reference answers, difficulty (`EASY`/`MEDIUM`/`HARD`), tags; strictly gated to `question_bank.manage` (blocked from Interviewers and active drive applicants).
- **Round Question Recipe & Shortage Meter:** Configure per-difficulty counts + tag filter on each round with live bank supply warning before publish.
- **Deterministic Seeded Draw Engine:** On-demand HMAC-SHA256 seed draw (`ORDER BY id ASC` + `mulberry32` Fisher-Yates), locked immutable snapshot in `drawn_question_sets`, graceful shortage fallback badge, and audited **"Regenerate Set (reason required)"**.
- **Interviewer-Controlled Slot Allotment:** Interviewers (`interview.schedule.assigned`) and Leads (`interview.schedule.all`) allot/re-allot Online (manual Meet/Zoom URL + 1-click Jitsi generator w/ moderator login hint) or Offline (venue/room) slots; surfaces Postgres `btree_gist` conflict errors cleanly. Candidate sees slot card + **"Unavailable — Request New Slot (reason)"** modal.
- **50/50 Live Interview Cockpit (`/club/[slug]/interviews/[applicationId]/[roundId]`):** Left candidate pane + Right locked question set, hidden reference answers, per-question quick notes, non-blocking timer, overall **1–10 score + Pass/Fail** blind scorecard, and **"Flag COI"** immediate recusal.

### Acceptance Criteria & Verification Gate
- [ ] Drawing a question set twice returns the exact same locked snapshot; regenerating with a reason increments `draw_version` and writes an audit log; short banks draw all available items with a warning badge instead of erroring.
- [ ] Assigning overlapping slots to the same interviewer OR to the same candidate across 2 applied roles fails atomically at the Postgres GIST constraint with a clear UI message.
- [ ] Candidate requesting reschedule notifies the assigned interviewer and allows 1-step slot re-allotment.
- [ ] Multi-panelist blind scoring hides teammate scorecards until the viewer submits their own scorecard; COI recusal removes access immediately and alerts Domain Lead.
- [ ] Unit tests pass for seeded draw determinism, shuffle distribution, and shortage handling.

---

## Milestone 5 — Leaderboard, Bulk Decisions, Atomic Member Conversion & Exports (Days 13–15 · Dec 27–29)

### Deliverables
- **Applicants Pipeline & Leaderboard (`/club/[slug]/drives/[driveId]/applicants`):** Domain-scoped table, anonymous R1 masking (`Candidate #A104`), average score calculation across rounds, deterministic tie-breakers (Final Round -> Previous Round -> Submission Timestamp -> Manual Lead Tie-Break), and audited **"Reopen Scorecard (reason required)"**.
- **Bulk Decisions & Offers:** Bulk Shortlist, Waitlist, Reject, Issue Offer (with optional expiry) + in-app notifications.
- **Atomic Offer Acceptance -> Member Conversion:** Candidate clicks `Accept Offer` on `/dashboard` -> single Postgres transaction locks applications, marks offer `ACCEPTED`, upserts `club_members` (`ACTIVE`, position's domain) + `member_role_assignments` (position's `target_role_id`), enforces `PICK_ONE` dual-role policy by auto-declining sibling club offers, and logs audit entry.
- **Drive Analytics & Audited Exports:** Per-role funnel conversion bars + branch/semester/campus breakdown tables; RBAC-gated (`applicant.export`), formula-injection-safe CSV download (`/api/export/csv`) and 1-click Copy Emails/Phones for WhatsApp (both writing `audit_logs`); Club Audit Log viewer (`/club/[slug]/audit`).

### Acceptance Criteria & Verification Gate
- [ ] Accepting an offer atomically adds the candidate to the club's Member Directory with the exact domain & role; `PICK_ONE` drives auto-decline the student's second offer in that club.
- [ ] Pure Interviewer (`rank = 40`) gets `403` calling `/api/export/csv` or bulk decision actions.
- [ ] CSV export escapes leading `=`, `+`, `-`, `@` payloads and records `applicant.export_csv` in `audit_logs`.
- [ ] Unit tests pass for tie-breaker ordering, dual-role offer logic, and CSV formula-injection neutralization.

---

## Milestone 6 — DPDP Privacy, Automated RLS Isolation Suite, Deploy & Dry-Run (Days 16–19 · Dec 30 – Jan 3)

### Deliverables
- **India DPDP Privacy Hub (`/dashboard/privacy`):** Consent record display, self-service JSON export (`/api/dpdp/export`), self-service Account Deletion (anonymizes PII while preserving aggregate stats; blocked during impersonation), and 6-month post-archive rejected-applicant anonymization flag + Lead/Super-Admin purge trigger.
- **Automated Postgres RLS & Security Integration Test Suite (`tests/rls/`):** Runs against real Postgres verifying:
  1. Cross-club isolation (Club A Head/Lead cannot read or mutate Club B drives, members, questions, applicants, or audit logs).
  2. Interviewer has zero direct `SELECT` on `question_bank_items`.
  3. Active drive applicant is denied access to that drive's bank, applicants, and evaluations.
  4. Blind scoring hides sibling evaluations before submission.
  5. Last Co-Head trigger blocks orphaning a club.
  6. Impersonation blocks password change, DPDP delete, and ownership transfer.
- **CI/CD & `$0` Production Launch:** `.github/workflows/ci.yml` (typecheck + lint + unit + RLS tests), `.github/workflows/keepalive.yml` (4-day ping to `/api/health`), Vercel Hobby + Supabase Free production deployment.
- **Jan 2–3 Dress Rehearsal:** Full end-to-end dry run of a simulated multi-round PESU club recruitment drive from signup -> offer acceptance -> member directory -> CSV export.

### Acceptance Criteria & Verification Gate
- [ ] 100% of unit tests and Postgres RLS security tests pass in CI.
- [ ] Self-service JSON export downloads valid user data; account deletion removes all PII (`srn = NULL`, anonymized name/email/phone/URLs) without breaking historical club funnel counts.
- [ ] Production URL live on Vercel Hobby + Supabase Free at **\$0/month**, with `/api/health` returning `200 OK`.
- [ ] Zero-spreadsheet end-to-end dry-run walkthrough signed off prior to **January 4, 2027**.

---

## Post-Jan 4 Roadmap (Tracked, Not Built in Phase 1A)

- **Phase 1B (Jan 5–15):** Custom Role Builder UI (zero schema change), Candidate Self-Booking Slots, Conditional Form Branching, Google Calendar API OAuth, Candidate Timed Online Quizzes, Google OAuth & Brevo transactional email (300/day free).
- **Phase 2 (Jan–Feb):** Event Management (reusing polymorphic Form Builder, team tasks/checklists, QR attendance, PDF certificates, calendar, event budgets, member attendance/contributions) + Record-Keeping Finance Ledger (income, sponsorships, fees, grants, expenses, receipts, threshold approvals, reimbursements, treasurer dashboard; zero payment gateway).
