# Product Requirements Document (PRD)
## PES University Club Management & Recruitment Portal

- **Version:** 1.0 (Discovery Freeze)
- **Date:** 2026-12-15
- **Target MVP Launch:** Before January 4, 2027 (Phase 1A)
- **Operating Budget:** \$0/month (Strictly Free Tier)
- **Decision Reference:** `docs/DECISIONS.md` (`DEC-001` – `DEC-043`)

---

## 1. Executive Summary & Vision

PES University student clubs currently run recruitments across fragmented Google Forms, spreadsheets, WhatsApp groups, and ad-hoc Google Meet links—leading to lost applications, manual scheduling collisions, leaked interview questions, zero auditability, and painful post-drive member onboarding.

This portal is a **multi-tenant (`club_id`-scoped) web platform built for PES University (RR & EC campuses)** where clubs manage their identity, team hierarchy, end-to-end multi-round recruitment drives (online and offline), randomized interviewer question sets, and member rosters in one place—with clean forward-compatible architecture for Phase 2 Event Management and Record-Keeping Finance Management.

> [!IMPORTANT]
> **#1 Success Metric (`DEC-007`):** **Zero-spreadsheet drive completion** — at least one real PESU club runs an entire multi-round recruitment drive end-to-end (application -> screening -> interviews -> scoring -> offers -> automatic member onboarding) on this portal without falling back to Google Forms or Sheets.

---

## 2. Target Users & Personas

| Persona | Description | Primary Jobs-to-be-Done |
|---|---|---|
| **Platform Super-Admin** | Portal owner / student administrator | Provision official PESU clubs, assign initial Co-Heads, reset forgotten passwords, moderate/ban abusive accounts, view global audit logs, safely impersonate users for live debugging. |
| **Club Co-Head / Vice-Head** | Elected club leadership (1+ Co-Heads per club) | Complete 5-step club setup & branding, manage domains/members/roles, oversee all recruitment drives & analytics, transfer leadership on graduation. |
| **Domain Lead** | Department lead (e.g., Web Dev, AI/ML, Design) | Build per-role recruitment forms & round pipelines, curate domain question banks, assign interviewers, review leaderboards, issue bulk decisions & export shortlisted contacts. |
| **Recruiter / Interviewer** | Core member evaluating candidates | Allot/re-allot interview slots to assigned candidates, draw deterministic randomized question sets during live interviews, record 1–10 scores + Pass/Fail + notes, flag conflicts of interest. |
| **Core Member / Member** | Active club member | Browse club member directory, view internal announcements, manage own profile. (Can simultaneously apply to other clubs or other domains.) |
| **PESU Student (Applicant)** | Any registered PESU student (RR / EC) | Discover clubs & open drives, submit/edit applications before deadline, track live stage progress, view venue/Meet link, request slot reschedule if unavailable, accept/decline offers. |

---

## 3. Release Phasing & MoSCoW Scope

### Phase 1A — Jan 4, 2027 Launch (MUST Have)
1. **Auth & PESU Profile:** Email + Password signup (email verification OFF to avoid Supabase Free 2-email/hr limit), unique format-validated SRN (`PES1UG...` / `PES2UG...`), Campus (`RR` / `EC` / `BOTH`), Branch, Semester, Phone, DPDP consent notice.
2. **Super-Admin Console:** Create/suspend clubs, assign/override Club Co-Heads, user search/ban/manual password reset, global immutable audit log viewer, **guarded User Impersonation** (30-min signed session, non-dismissible banner, blocks impersonating Super-Admins, dual-actor logging).
3. **Clubs, Branding & Announcements:** Full 5-step Club Setup Wizard (Identity, Vision/Bio, Compressed Logo/Banner uploads, Socials & Domains, Accent Color w/ WCAG contrast check), public club directory & search, public club landing page, public vs members-only Club Announcements feed.
4. **RBAC (Multi-Tenant):** 9 preset roles (multiple Co-Heads `rank=100` supported), 11 granular backend-enforced permissions (`applicant.export` separated from `applicant.view`), domain-level & per-round scoping, additive multi-role membership, self-serve Co-Head promotion/ownership transfer invariant (`>= 1` Co-Head), flat custom-role DB schema ready for Phase 1B.
5. **Recruitment Engine:**
   - Drives (Draft/Open/Closed/Archived), multiple drives/year, "Duplicate Drive/Form" template, configurable max roles/applicant (default 2) with independent per-role pipelines.
   - Positions with seat counts, domain mapping, hard eligibility rules (Campus, Semester, Branch) + "Open to all" toggle.
   - Form Builder: Common + per-role question sections, 8 field types (Short text, Paragraph, MCQ, Checkboxes, Dropdown, `https://` URL/Link, Date/Time, Linear scale), validation, drag-and-drop reorder, local + server draft autosave, edit-until-deadline/shortlist, deadline extension & manual late override.
   - Per-role Round Pipelines (initialized from drive default): Form Screening, Online Interview, Offline Interview (venue/room), Group Discussion, etc.
   - Online Links: Hybrid manual Google Meet/Zoom/Teams URL paste + 1-click Jitsi room generator (with moderator sign-in hint).
   - **Interviewer Question Bank & Randomized Sets:** Per-domain/role questions with tags, difficulty, hidden reference answers; round difficulty/tag recipes with pre-publish shortage warnings & graceful runtime fallback; on-demand deterministic seeded draw (`application_id` + `round_id`) locked permanently + audited "Regenerate (reason required)"; live interview cockpit (per-question notes/scores + non-blocking timer); strict anti-leak RLS + active-applicant COI blocking.
   - **Interviewer-Controlled Slot Allotment:** Interviewers/Leads allot & re-allot slots to assigned candidates with hard overlap detection (both interviewer & candidate across roles); candidate 1-click "Unavailable — Request new slot (with reason)" button.
   - **Evaluation & Anti-Bias:** Simple 1–10 overall score + Pass/Fail tag (averaged across panelists, equal weight per round), blind multi-panelist scoring, optional anonymous Round 1 screening, "Flag Conflict of Interest" recusal, deterministic tie-breakers, Lead/Head audited scorecard reopen.
   - **Decisions, Offers & Analytics:** Bulk Shortlist/Waitlist/Reject/Offer, candidate Accept/Decline Offer (optional expiry + dual-role club policy) -> **atomic auto-conversion into `club_members`**, in-app notifications, live per-role funnel + branch/semester/campus breakdown, RBAC-gated audit-logged CSV export & 1-click copy emails/phones for WhatsApp.
6. **Member Management (Core):** Club member directory & profiles, role/domain assignment, `ACTIVE` / `INACTIVE` / `ALUMNI` / `REMOVED` lifecycle.
7. **DPDP Privacy & Security:** Self-service JSON data export, self-service account deletion (PII anonymization preserving aggregate stats), 6-month post-archive rejected-applicant anonymization flag, Zod validation, lightweight `$0` rate limiting, automated RLS cross-club isolation test suite.

### Phase 1B — Post-Jan 4 Fast Follow (SHOULD Have)
- Custom Role Builder UI (zero DB migration — uses Phase 1A flat permission tables).
- Candidate Self-Booking Interview Slots.
- Arbitrary Conditional Form Branching (`if Qx == Y show Qz`).
- Google Calendar API OAuth for automatic Google Meet creation.
- Candidate-facing Timed Online Quizzes / Aptitude Tests.
- Google OAuth login & Brevo transactional email notifications (300/day free).

### Phase 2 — Semester Operations (COULD Have — Schema-Aligned in Phase 1A)
- **Event Management:** Reuses Phase 1A Form Builder (`forms` polymorphic owner), public/internal events, team tasks/checklists, QR check-in attendance, auto-generated PDF participation certificates, calendar view, event-linked budgets, member attendance & contribution tracking.
- **Finance Management:** Record-keeping ledger only (income, sponsorships, fees, grants, expenses, categories, compressed receipt uploads/links, event budget vs actuals, threshold-based expense approvals, reimbursements, treasurer dashboard & reports, restricted to Head/Treasurer).

### Explicitly Out of Scope (WON'T Have)
- Open multi-college self-serve onboarding or club approval queues.
- Online payment gateways (Razorpay/Stripe/automated UPI processing).
- Native mobile apps (iOS/Android) or multi-language i18n (English only).
- Paid infrastructure or email verification on Supabase Free before Jan 4.

---

## 4. Detailed Functional Requirements (Phase 1A)

### 4.1 Accounts, PESU Identity & Onboarding
- **FR-AUTH-1:** Users register with Email, Password (min 8 chars), Full Name, unique **SRN** (format-validated regex covering PESU UG/PG SRNs, normalized uppercase), Campus (`RR` or `EC`), Branch, Semester, Phone, and explicit DPDP consent checkbox.
- **FR-AUTH-2:** Email confirmation is disabled in Supabase Auth for Phase 1A so burst signups never hit the 2-emails/hour free limit.
- **FR-AUTH-3:** One global user account works across all PESU clubs simultaneously (e.g., Co-Head of Club A, Member of Club B, Applicant to Club C).
- **FR-CLUB-1:** Only Platform Super-Admins can create clubs (assigning name, unique URL slug, campus `RR`/`EC`/`BOTH`, and initial Co-Head by SRN/email).
- **FR-CLUB-2:** Assigned Co-Head completes a **5-step Club Setup Wizard**:
  1. Basics (Name, Category, Campus, Tagline)
  2. Story (Description, Vision & Mission)
  3. Media (Compressed Logo <= 500 KB, Banner <= 800 KB via client-side resize/WebP conversion before Supabase Storage upload)
  4. Structure & Links (Domains/Departments, Instagram/GitHub/LinkedIn/Website URLs validated as `https://`)
  5. Theme (Primary Accent Color picker with live preview and automatic WCAG AA text-contrast fallback)
- **FR-CLUB-3:** Public directory (`/clubs`) supports search/filter by name, category, campus, and "Currently Recruiting". Public club page (`/c/[slug]`) displays club profile, domains, public announcements, and active drives.

### 4.2 RBAC, Ownership & Super-Admin Console
- **FR-RBAC-1:** Every mutating Server Action and API route verifies session auth + club membership + required permission key + scope (domain/round) on the server, backed by Postgres RLS policies.
- **FR-RBAC-2:** Hierarchy enforcement: a user cannot assign, revoke, or modify any role with `rank >= their own max rank`, nor grant permissions they do not possess.
- **FR-RBAC-3:** Multiple Co-Heads (`rank = 100`) are supported per club. Any Co-Head can promote a member to Co-Head or step down (with password re-confirmation) **only if `count(active_co_heads) > 1`**. The last Co-Head must execute an atomic **Transfer Ownership** transaction (promoting a successor + demoting self to `Core Member` or `Alumni`).
- **FR-RBAC-4:** Members may hold multiple roles inside the same club; effective permissions = union of role permissions (respecting domain/round scopes).
- **FR-ADMIN-1:** Super-Admin Console (`/admin`) provides: Club CRUD & suspend/reactivate, emergency Co-Head reassignment, User search/suspend/ban, Manual Password Reset (generates temporary password via Supabase Admin API, audit-logged), Global Audit Log viewer (filterable by club/actor/action), and **Guarded User Impersonation** (30-min signed HTTP-only cookie, loud red persistent header banner with "Exit Impersonation", forbidden against other Super-Admins, dual-actor logging on every write).

### 4.3 Recruitment Engine
- **FR-REC-1 (Drives & Positions):** Heads/Vice-Heads/Domain Leads create drives with title, description, open/close timestamps, max roles per applicant (default `2`), dual-role offer policy (`ALLOW_MULTIPLE` | `PICK_ONE`), and positions (title, domain, seats, target member role on accept, eligibility rules for campus/branch/semester + "Open to all" toggle).
- **FR-REC-2 (Form Builder):** Each drive has a Common Questions section plus optional per-role sections automatically rendered for the role(s) selected by the applicant. Supports 8 field types: `SHORT_TEXT`, `PARAGRAPH`, `MCQ`, `CHECKBOXES`, `DROPDOWN`, `URL`, `DATETIME`, `LINEAR_SCALE`. Supports required flags, min/max length or scale bounds, drag-and-drop ordering, and 1-click "Duplicate Drive & Form". All `URL` fields reject non-`https://` schemes.
- **FR-REC-3 (Applications & Lifecycle):** Applicants can save drafts (localStorage + server autosave), submit up to `max_roles`, and edit submitted responses until the drive deadline or until moved past Round 1 (whichever comes first). Hard eligibility validation blocks ineligible roles (unless overridden). Leads/Heads can extend drive deadlines or grant a per-user late submission override.
- **FR-REC-4 (Per-Role Round Pipelines):** Drive defines a default round sequence (e.g., R1 Form Screening -> R2 Technical Interview -> R3 HR), cloned per position and customizable per role. Each round specifies name, mode (`ASYNC_FORM` | `ONLINE` | `OFFLINE`), optional venue/room or default panel meeting URL, and assigned interviewers.
- **FR-REC-5 (Question Bank & Deterministic Randomized Sets):**
  - Domain Leads/Heads manage questions per domain/role with: prompt, reference answer/rubric key (never exposed to applicants), difficulty (`EASY` | `MEDIUM` | `HARD`), and tags.
  - Rounds configure a draw recipe (e.g., `2 Easy + 2 Medium + 1 Hard`, optional tag filter). Saving/publishing displays a non-blocking shortage warning if bank supply < recipe demand.
  - When an assigned interviewer opens a candidate's live interview cockpit and clicks **"Draw Question Set"**, the server generates a deterministic cryptographic seed from `(application_id, round_id, draw_version)`, draws questions without replacement (gracefully drawing all available with a shortage warning badge if short), and locks the set in Postgres.
  - An audited **"Regenerate Set"** action requires a mandatory reason and increments `draw_version`, logging old/new seeds.
  - **Strict Leak Protection:** Full bank browsing requires `question_bank.manage`; Interviewers only read drawn sets for their assigned candidates; any user with an active application in that drive is automatically denied access to that drive's question bank, applicants, and evaluations.
- **FR-REC-6 (Live Interview Cockpit & Scoring):** Displays candidate profile/form answers (or anonymized ID if R1 anonymous screening is active), drawn questions with hidden reference answers, per-question quick notes/scores, optional non-blocking elapsed/countdown timer, overall **1–10 score**, **Pass/Fail** recommendation, and comments.
- **FR-REC-7 (Slot Allotment & Rescheduling):** Interviewers and Leads allot time slots (start, end, mode, offline venue/room OR pasted Google Meet/Zoom URL OR 1-click Jitsi room link with moderator login hint) directly to assigned candidates. Server enforces hard overlap conflict checks for both the interviewer and the candidate (across all roles/drives). Candidates see their allotted slot + "Join Meeting" / Venue card on their dashboard and can click **"Unavailable — Request New Slot"** (with reason), notifying the assigned interviewer to re-allot.
- **FR-REC-8 (Blind Review, COI & Ranking):**
  - Multi-panelist evaluations on the same candidate/round remain hidden from each panelist until they submit their own scorecard.
  - Interviewers can click **"Flag Conflict of Interest"** to immediately recuse themselves (hides candidate, clears slot assignment, alerts Domain Lead).
  - Leaderboard ranks candidates per role by average score across completed rounds (equal weight), breaking ties by: (1) Final round score -> (2) Previous round score -> (3) Earlier submission timestamp -> (4) Manual Lead tie-break.
  - Leads/Heads can reopen a submitted scorecard with a mandatory audited reason.
- **FR-REC-9 (Decisions, Offers & Auto-Onboarding):** Leads/Heads execute bulk Shortlist, Waitlist, Reject, or Issue Offer (with optional offer expiry timestamp). Applicants receive in-app notifications and click **Accept** or **Decline** on their dashboard. Clicking **Accept** executes an atomic DB transaction that marks the offer accepted, creates/updates the `club_members` record (status `ACTIVE`) with the position's domain & target role, enforces the club's dual-role offer rule if applicable, and logs an audit entry.
- **FR-REC-10 (Analytics & Exports):** Drive Dashboard shows live per-role funnel counts/conversion rates and branch/semester/campus breakdowns. Users with `applicant.export` can export filtered CSVs or 1-click copy emails/phone numbers for WhatsApp announcements; every export writes an immutable audit log entry.

### 4.4 Member Management (Phase 1A)
- **FR-MEM-1:** Club Member Directory displays active members filterable by domain, role, campus, and status (`ACTIVE`, `INACTIVE`, `ALUMNI`, `REMOVED`).
- **FR-MEM-2:** Heads/Vice-Heads/authorized leads can add existing PESU users manually by SRN/email, assign/revoke roles (strictly below own rank), assign domains, transition members to `INACTIVE`/`ALUMNI`, or remove members (audit-logged).

---

## 5. Non-Functional Requirements & `$0/month` Guardrails

| Category | Requirement & Hard Guardrail |
|---|---|
| **Scale & Concurrency** | Support 5–30 PESU clubs, 50–100 members/club, 200–1,000 applicants/drive, and ~150 concurrent users via Supabase Supavisor transaction pooling and lean indexed queries. |
| **Database Budget** | Stay well inside **Supabase Free 500 MB DB**: store compact JSONB for form answers, log high-signal audit events only (not draft autosaves), enforce max text lengths via Zod. |
| **Storage Budget** | Stay inside **Supabase Free 1 GB Storage / 5 GB Egress**: zero PDF resume uploads (external `https://` URLs only); client-side compress club logos (<= 500 KB) & banners (<= 800 KB) to WebP before upload. |
| **Auth / Email Budget** | **Zero outbound emails** in Phase 1A (Auth verification OFF, in-app notifications + WhatsApp/Gmail export) to avoid Supabase's 2-emails/hr cap and Resend/Brevo daily ceilings. |
| **Security & Isolation** | Defense-in-depth: Next.js Server Action RBAC guards + Zod input validation + Postgres Row-Level Security (RLS) on every tenant table + automated cross-club RLS isolation tests + lightweight middleware/Postgres rate limits on login, signup, submit, and impersonation. |
| **India DPDP Privacy** | Explicit consent timestamp recorded at signup & application submit; self-service JSON data download; self-service account deletion anonymizes PII (`name`, `email`, `phone`, `srn`, resume URLs) while preserving aggregate club metrics; drives archived > 6 months flag rejected-applicant PII for one-click/scheduled anonymization. |
| **UX & Accessibility** | **Desktop-first UI** optimized for high-density club ops (Form Builder, Interviewer Cockpit, Pipeline Tables, Super-Admin Console), while keeping public club pages & applicant forms cleanly usable on phones; Dark Mode toggle; WCAG AA contrast auto-check on club accent colors; English only. |

---

## 6. Critical Edge Cases & Handling

| Edge Case | Required System Behavior |
|---|---|
| **Duplicate / burner accounts** | `srn` is required, normalized uppercase, format-validated, and `UNIQUE` in Postgres; rate-limited signup blocks automated bursts. |
| **Student forgets password (no email)** | Student contacts Super-Admin/Club Head -> Super-Admin generates a one-time temporary password via Super-Admin Console (audit-logged); user changes password on next login. |
| **Last Club Head graduates / leaves** | UI & backend block stepping down if `active_co_heads == 1`; must execute Transfer Ownership (password-confirmed) or Super-Admin performs emergency override. |
| **Member applies to own club's drive** | Backend + RLS detect active application in `drive_id` and automatically hide that drive's question bank, applicants, and evaluations from that user (even if they hold a club role). |
| **Candidate applies to 2 roles -> overlapping interview slots** | Slot allotment checks all existing slots for both `interviewer_id` AND `applicant_user_id` across all roles/clubs and blocks overlapping intervals. |
| **Candidate receives 2 offers from same club** | Enforced per drive's `dual_role_offer_policy`: if `PICK_ONE`, accepting Offer A atomically declines Offer B and frees its seat for waitlist promotion. |
| **Question bank shorter than round recipe** | Warning shown at round publish time; at interview time, draw engine returns all available matching questions with a visible shortage badge instead of failing. |
| **Interviewer no-show / candidate unavailable** | Candidate clicks "Unavailable — Request New Slot" (reason logged); Interviewer or Domain Lead swaps interviewer or allots a new slot in 2 clicks; candidate dashboard updates immediately. |
| **Supabase Free 7-day inactivity pause** | Documented ops runbook (GitHub Actions lightweight health-ping cron every 5 days during off-season) so the DB stays warm at `$0`. |

---

## 7. Phase 2 Forward-Compatibility Hooks (Built into Phase 1A Schema)

1. **Polymorphic Form Builder:** `forms` table uses `(owner_type: 'RECRUITMENT_DRIVE' | 'EVENT', owner_id)` so Phase 2 Event Registrations reuse the exact Phase 1A Form Builder with zero schema rewrite.
2. **Reserved RBAC Keys:** `event.manage`, `finance.view`, `finance.manage`, `finance.approve` exist in the permission registry and preset `Event Manager` / `Treasurer` roles from day one.
3. **Member Lifecycle Readiness:** `club_members` tracks `joined_at`, `status`, and `domain_id` cleanly ready for Phase 2 event attendance and contribution logs.
4. **Budget-Ready Events:** Phase 2 `events` and `finance_transactions` tables will reference `clubs(id)` and optional `event_id` with strictly record-keeping ledger semantics (no payment gateway tables needed).
