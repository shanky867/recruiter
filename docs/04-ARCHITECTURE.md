# System Architecture & Tech Stack Proposal
## PES University Club Management & Recruitment Portal

- **Version:** 1.0
- **Date:** 2026-12-15
- **Hosting Budget:** \$0/month (Vercel Hobby + Supabase Free + GitHub Actions)
- **Decision Reference:** `DEC-002`, `DEC-005`, `DEC-006`, `DEC-008`, `DEC-011`, `DEC-014`, `DEC-025`, `DEC-030`, `DEC-040`, `DEC-041`

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Client["Browser (Desktop-First UI + Mobile-Usable Public Forms)"]
        UI["Next.js App Router Pages\nTailwind + shadcn/ui + Dark Mode"]
        Draft["localStorage Draft Autosave"]
        ImgComp["Native Canvas WebP Compressor\n(Logos <=500KB, Banners <=800KB)"]
    end

    subgraph Edge["Vercel Hobby ($0/mo) — Single Full-Stack Monolith"]
        MW["Next.js Middleware\nSession Refresh + Ban Check"]
        RSC["Server Components\n(Data Fetching)"]
        SA["Server Actions\n(Zod + RateLimit + RBAC Guard)"]
        API["Route Handlers\n(/api/export/csv, /api/dpdp/export,\n/api/admin/impersonation, /api/health)"]
    end

    subgraph Supabase["Supabase Free Tier ($0/mo)"]
        Auth["Supabase Auth\n(Email+Password, Verification OFF)"]
        Pool["Supavisor Transaction Pooler\n(Port 6543, prepare: false)"]
        PG["PostgreSQL 15+ (500 MB)\n23 Tables + RLS + btree_gist"]
        Stor["Supabase Storage (1 GB)\nclub-assets Bucket"]
    end

    subgraph External["Zero-Cost External Services"]
        Meet["Manual Google Meet / Zoom\n+ Jitsi Fallback URLs"]
        GHA["GitHub Actions\nCI Tests + 5-Day Keep-Alive Ping"]
    end

    UI --> MW
    Draft -.-> UI
    ImgComp --> Stor
    MW --> RSC
    MW --> SA
    MW --> API
    RSC --> Pool
    SA --> Pool
    API --> Pool
    SA --> Auth
    Pool --> PG
    UI -.-> Meet
    GHA -.-> API
```

---

## 2. Tech Stack & Dependency Justification (Minimal Footprint)

| Layer | Choice | Why (and What We Deliberately Avoided) |
|---|---|---|
| **Framework** | **Next.js 15 (App Router, TypeScript strict)** | Single monolith repo: SSR + Server Actions + Route Handlers with zero separate REST API boilerplate. |
| **UI & Styling** | **Tailwind CSS v4 + shadcn/ui (Radix) + `lucide-react` + `next-themes`** | Accessible keyboard-navigable components, native Dark Mode, dynamic CSS variable (`--club-accent`) theming with WCAG contrast check. |
| **Drag & Drop** | **`@dnd-kit/core` + `@dnd-kit/sortable`** | Lightweight, accessible reordering for the Form Builder (`DEC-024`). |
| **Analytics Visuals** | **Pure Tailwind/SVG funnel & distribution bars** | Zero heavy charting bundle (skips Recharts/Chart.js peer-dep overhead for 2 simple funnel/breakdown views). |
| **Database & ORM** | **Supabase Postgres + Drizzle ORM (`postgres.js`)** | Type-safe SQL queries, fast cold starts (no Prisma binary engine overhead on Vercel Hobby), full control over Postgres `btree_gist`, triggers, and RLS. |
| **Auth & Storage** | **`@supabase/ssr` + `@supabase/supabase-js`** | Cookie-based SSR auth sessions + signed/public storage uploads. Native browser `<canvas>` compresses images to WebP client-side before upload (zero extra image library). |
| **Validation** | **Zod** | Shared schemas across client forms and Server Actions; strict `https://` URL validator and PESU SRN regex validator. |
| **Testing** | **Vitest** (+ lightweight Postgres RLS integration tests) | Fast unit tests for RBAC, deterministic question draws, tie-breakers, plus mandatory cross-club RLS isolation verification (`DEC-040`). |

---

## 3. Critical Pattern: Enforcing Postgres RLS with Drizzle ORM

> [!IMPORTANT]
> **Classic pitfall avoided:** Connecting Drizzle directly as the `postgres` superuser **silently bypasses all Postgres RLS policies**. We eliminate that risk with two explicit DB handles.

### 3.1 Dual-Handle Database Access
1. **`withUserContext(ctx, fn)` (Default for 95% of queries):**
   Opens a Drizzle transaction over Supavisor (`prepare: false`) and immediately sets the Postgres session role and JWT claim to the **effective user** (which is `impersonatedUserId` during impersonation, never Super-Admin):
   ```sql
   SET LOCAL ROLE authenticated;
   SELECT set_config('request.jwt.claim.sub', $1, true);
   SELECT set_config('request.jwt.claim.role', 'authenticated', true);
   ```
   Every `SELECT`/`INSERT`/`UPDATE`/`DELETE` inside `fn` is **independently enforced by Postgres RLS**, providing true defense-in-depth behind our TypeScript RBAC guard.
2. **`dbAdmin` (Narrowly scoped privileged operations ONLY):**
   Used strictly inside server-side domain functions after TypeScript RBAC + COI checks pass, for operations that intentionally cross standard user RLS:
   - `drawQuestionSet()` (reads `question_bank_items` on behalf of an assigned Interviewer who has zero direct `SELECT` on the bank, then writes the locked snapshot into `drawn_question_sets`).
   - `appendAuditLog()` (inserts into append-only `audit_logs` with `actor_user_id` + optional `impersonated_user_id`).
   - `checkRateLimit()` (upserts `UNLOGGED rate_limit_buckets`).
   - Super-Admin Console mutations (creating clubs, manual password resets via Supabase Admin API, emergency Head transfer).

### 3.2 Supavisor Connection Pooling (`~150 Concurrent Users`)
- Runtime queries use Supabase's **Transaction Pooler** (`DATABASE_POOL_URL`, port `6543`) with `postgres(url, { prepare: false, max: 3, idle_timeout: 20 })`.
- Drizzle migrations use the **Direct / Session URL** (`DATABASE_DIRECT_URL`, port `5432`) strictly in CLI/CI.

---

## 4. Core Subsystem Designs

### 4.1 Deterministic Seeded Question Draw Engine (`DEC-025`, `DEC-026`)
- **Seed generation:** `seed = HMAC-SHA256(QUESTION_SEED_SECRET, "${applicationId}:${roundId}:v${drawVersion}").slice(0, 16)` — unpredictable before draw, 100% reproducible afterward.
- **Deterministic draw algorithm:**
  1. Verify interviewer is assigned to `round_id`, has no COI flag, and is NOT an active applicant in `drive_id`.
  2. Check if an active `drawn_question_sets` row already exists for `(application_id, round_id)` -> if yes, return it immediately (idempotent).
  3. Query active `question_bank_items` for `(club_id, domain_id)` matching optional recipe `tags`, **explicitly `ORDER BY id ASC`** (critical so identical seeds always shuffle the exact same input order).
  4. Partition by `EASY` / `MEDIUM` / `HARD` and shuffle each bucket using a deterministic PRNG (`mulberry32` seeded from `seed`).
  5. Slice requested counts per bucket. If any bucket has fewer items than requested, take all available and set `shortage_warning` (never crash!).
  6. Persist immutable snapshot (`prompt`, `reference_answer`, `difficulty`, `tags`) into `drawn_question_sets` inside a transaction (`UNIQUE` partial index on active set prevents double-draw race conditions).
- **Audited Regeneration:** Requires non-empty `reason`; marks previous row `is_active = false`, increments `draw_version`, draws with new seed, and writes `question_set.regenerate` to `audit_logs`.

### 4.2 Guarded Super-Admin Impersonation (`DEC-014`)
- **Cookie:** `__Host-imp` (in prod; `imp_session` on localhost), `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age=1800` (30 min).
- **Token format:** `base64url(JSON({ realActorId, targetUserId, exp, jti })) + "." + HMAC-SHA256(IMPERSONATION_SECRET)`.
- **`getAuthContext()` output:**
  ```ts
  type AuthContext = {
    realActorId: string;       // Always the authenticated Supabase user
    effectiveUserId: string;   // targetUserId when impersonating, else realActorId
    isImpersonating: boolean;
    isSuperAdminEffective: boolean; // ALWAYS false while isImpersonating === true
  };
  ```
- **Hard blocks while `isImpersonating === true`:** `/api/auth/password`, DPDP account deletion, and `club.ownership.transfer` reject immediately with `403`.

### 4.3 Club Branding & Contrast Safety (`DEC-041`)
- The 5-step wizard lets Co-Heads pick a hex `accent_color` (validated `/^#[0-9A-Fa-f]{6}$/`).
- On club pages, we compute relative luminance (WCAG 2.1 formula) and automatically pick `#FFFFFF` or `#0F172A` foreground text (`>= 4.5:1` contrast) and adjust dark-mode tint luminance so custom colors never produce unreadable buttons.

### 4.4 Hybrid Online Interview Links (`DEC-030`)
- Primary: Lead/Interviewer pastes any validated `https://` meeting URL (Google Meet / Zoom / Teams) at the round default or slot level.
- Fallback: 1-click **"Generate Jitsi Room"** produces `https://meet.jit.si/pesu-${clubSlug}-${crypto.randomBytes(6).toString('hex')}` with `is_jitsi = true` and displays a clear inline reminder: *"Public Jitsi requires the interviewer to sign in once (Google/GitHub) as moderator to open the room."*

### 4.5 `$0/month` Operational Guardrails
- **Supabase 7-day inactivity pause:** GitHub Actions scheduled workflow (`0 6 */4 * *`) sends a `GET` request to `/api/health` (which runs `SELECT 1` against Postgres) every 4 days so the free DB never pauses mid-semester.
- **Rate Limiting (`DEC-040`):** `checkRateLimit(key, limit, windowSec)` executes a single atomic `INSERT ... ON CONFLICT DO UPDATE` against `UNLOGGED rate_limit_buckets` for:
  - Login: 10 attempts / 15 min per IP+email
  - Signup: 5 accounts / hour per IP
  - Application submit: 20 / hour per user
  - Impersonation start: 10 / hour per Super-Admin
- **Storage Enforcement:** Client compresses logos (`<= 500 KB`, max `512x512` WebP) and banners (`<= 800 KB`, max `1600x480` WebP); server route re-validates magic bytes (`image/webp`, `image/png`, `image/jpeg`) and byte length before writing to Supabase Storage `club-assets`.

---

## 5. Proposed Project Directory Structure

```text
recruiter/
├── docs/                           # Living specs (DECISIONS, OPEN_QUESTIONS, 01–06)
├── src/
│   ├── app/
│   │   ├── layout.tsx              # ThemeProvider + Global Impersonation Red Banner
│   │   ├── (public)/               # /, /clubs, /c/[slug], /c/[slug]/drives/[driveSlug]
│   │   ├── (auth)/                 # /login, /signup
│   │   ├── dashboard/              # Student Applicant Dashboard, Offers, Notifications, DPDP Privacy
│   │   ├── club/[slug]/            # Club Workspace (Desktop-first sidebar layout)
│   │   │   ├── wizard/             # 5-Step Club Setup Wizard
│   │   │   ├── overview/           # Announcements, quick stats
│   │   │   ├── members/            # Member Directory, roles, Co-Head ownership transfer
│   │   │   ├── question-bank/      # Domain-scoped Question Bank (strictly gated)
│   │   │   ├── drives/             # Drive list, Form Builder, Round Pipeline, Applicants, Leaderboard, Analytics
│   │   │   ├── interviews/         # Interviewer Slot Allotment + Live Interview Cockpit
│   │   │   └── audit/              # Club-scoped immutable audit log
│   │   ├── admin/                  # Super-Admin Console (Clubs, Users, Password Reset, Global Audit, Impersonation)
│   │   └── api/
│   │       ├── health/route.ts     # DB keep-alive health check
│   │       ├── export/csv/route.ts # RBAC-gated + audit-logged CSV export
│   │       ├── dpdp/export/route.ts# Self-service JSON export
│   │       └── admin/impersonation/route.ts
│   ├── db/
│   │   ├── index.ts                # Pooler client, withUserContext(), dbAdmin
│   │   ├── schema/                 # Drizzle tables split cleanly by domain (core, rbac, forms, recruitment, audit)
│   │   └── sql/                    # Raw SQL migrations for RLS policies, private.* helpers, btree_gist & triggers
│   ├── lib/
│   │   ├── auth/                   # Supabase SSR clients, getAuthContext(), impersonation HMAC
│   │   ├── rbac/                   # Permission constants, assertClubPermission(), COI check
│   │   ├── recruitment/            # Eligibility engine, deterministic draw engine, tie-breaker sorter, Jitsi helper
│   │   ├── security/               # Rate limiter, Zod URL/SRN validators, audit logger, image compression helper
│   │   └── utils/                  # UUIDv7 generator, WCAG contrast helper, CSV escaping (formula-injection safe!)
│   ├── actions/                    # Next.js Server Actions grouped by module
│   └── components/                 # shadcn/ui primitives + feature components (form-builder, cockpit, wizard)
├── tests/
│   ├── unit/                       # RBAC, seeded draw, tie-breakers, SRN/URL/CSV-injection tests
│   └── rls/                        # Automated Postgres RLS cross-club, COI & blind-scoring isolation tests
└── .github/workflows/
    ├── ci.yml                      # Typecheck + lint + Vitest
    └── keepalive.yml               # 4-day health ping to prevent Supabase Free pause
```

> [!TIP]
> **CSV Formula Injection Protection:** Our CSV export helper automatically prefixes any cell starting with `=`, `+`, `-`, or `@` with a single quote (`'`) so malicious applicant form answers cannot execute Excel formulas when a Club Lead opens the exported CSV.

---

## 6. Environment Variables (`.env.example`)

| Variable | Exposure | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Client + Server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client + Server | Supabase anon key (RLS enforced) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Admin API (password resets, DPDP auth user cleanup) |
| `DATABASE_POOL_URL` | Server only | Supavisor Transaction Pooler (`:6543`) for Drizzle runtime |
| `DATABASE_DIRECT_URL` | CLI/CI only | Direct Postgres (`:5432`) for Drizzle migrations & RLS test setup |
| `IMPERSONATION_SECRET` | Server only | 32-byte hex HMAC secret for signed impersonation cookies |
| `QUESTION_SEED_SECRET` | Server only | 32-byte hex HMAC secret for deterministic question seeds |
| `NEXT_PUBLIC_APP_URL` | Client + Server | Canonical site URL (e.g. `https://pesu-clubs.vercel.app`) |
