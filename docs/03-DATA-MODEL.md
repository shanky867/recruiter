# Data Model & Entity-Relationship Diagram (ERD)
## PES University Club Management & Recruitment Portal

- **Version:** 1.0
- **Date:** 2026-12-15
- **Database:** PostgreSQL (Supabase Managed) + Drizzle ORM
- **Budget Target:** Safely within Supabase Free **500 MB DB** & **1 GB Storage**
- **Decision Reference:** `DEC-001` – `DEC-043`

---

## 1. Postgres Design Standards

Following Supabase Postgres best practices:
- **Primary keys:** `profiles.id` is `uuid` referencing `auth.users(id)`. All other entities use **UUIDv7** (`uuid`, time-ordered via application/SQL generator) — prevents ID enumeration attacks on student applications/offers while preserving sequential B-tree index locality.
- **Data types:** `text` (never arbitrary `varchar(n)`), `timestamptz` (always timezone-aware), `boolean`, `integer`, `jsonb` (for flexible form payloads & audit diffs), and `numeric(12,2)` (reserved for Phase 2 finance).
- **Status enums:** `text` columns with explicit `CHECK` constraints rather than rigid Postgres `ENUM` types, enabling lock-free future migrations.
- **Multi-tenant isolation:** Every club-owned table carries a non-null `club_id uuid NOT NULL REFERENCES clubs(id)` column with a dedicated index so RLS policies filter directly without expensive multi-hop joins.
- **Foreign key indexing:** Every foreign key column and every RLS predicate column has an explicit B-tree (or partial/GIN/GIST) index.

---

## 2. Entity-Relationship Diagrams

### 2.1 Core Identity, Clubs, RBAC & Audit

```mermaid
erDiagram
    PROFILES ||--o{ CLUB_MEMBERS : "joins"
    CLUBS ||--o{ CLUB_MEMBERS : "has"
    CLUBS ||--o{ CLUB_DOMAINS : "organizes"
    CLUBS ||--o{ CLUB_ROLES : "defines"
    CLUBS ||--o{ CLUB_ANNOUNCEMENTS : "publishes"
    CLUB_ROLES ||--o{ CLUB_ROLE_PERMISSIONS : "grants"
    CLUB_MEMBERS ||--o{ MEMBER_ROLE_ASSIGNMENTS : "holds"
    CLUB_ROLES ||--o{ MEMBER_ROLE_ASSIGNMENTS : "assigned_as"
    CLUB_DOMAINS ||--o{ MEMBER_ROLE_ASSIGNMENTS : "scopes"
    PROFILES ||--o{ NOTIFICATIONS : "receives"
    PROFILES ||--o{ AUDIT_LOGS : "performs"
    CLUBS ||--o{ AUDIT_LOGS : "scopes"

    PROFILES {
        uuid id PK
        text srn UK
        text full_name
        text email
        text phone
        text campus
        text branch
        smallint semester
        boolean is_super_admin
        boolean is_banned
        timestamptz dpdp_consent_at
        timestamptz anonymized_at
    }

    CLUBS {
        uuid id PK
        text slug UK
        text name
        text category
        text campus
        text accent_color
        text status
        timestamptz wizard_completed_at
    }

    CLUB_DOMAINS {
        uuid id PK
        uuid club_id FK
        text name
        text slug
        boolean is_active
    }

    CLUB_ROLES {
        uuid id PK
        uuid club_id FK
        text name
        text slug
        smallint rank
        boolean is_system
    }

    CLUB_ROLE_PERMISSIONS {
        uuid role_id PK,FK
        text permission_key PK
    }

    CLUB_MEMBERS {
        uuid id PK
        uuid club_id FK
        uuid user_id FK
        uuid primary_domain_id FK
        text status
        timestamptz joined_at
    }

    MEMBER_ROLE_ASSIGNMENTS {
        uuid id PK
        uuid club_member_id FK
        uuid club_role_id FK
        uuid scope_domain_id FK
    }

    AUDIT_LOGS {
        uuid id PK
        uuid club_id FK
        uuid actor_user_id FK
        uuid impersonated_user_id FK
        text action
        text target_type
        uuid target_id
        jsonb diff_json
        timestamptz created_at
    }
```

### 2.2 Recruitment Engine, Polymorphic Form Builder & Question Bank

```mermaid
erDiagram
    CLUBS ||--o{ RECRUITMENT_DRIVES : "runs"
    CLUBS ||--o{ FORMS : "owns"
    FORMS ||--o{ FORM_FIELDS : "contains"
    RECRUITMENT_DRIVES ||--o{ DRIVE_POSITIONS : "opens"
    CLUB_DOMAINS ||--o{ DRIVE_POSITIONS : "owns"
    DRIVE_POSITIONS ||--o{ FORM_FIELDS : "optional_role_section"
    DRIVE_POSITIONS ||--o{ DRIVE_ROUNDS : "defines_pipeline"
    DRIVE_ROUNDS ||--o{ ROUND_EVALUATORS : "assigns"
    DRIVE_POSITIONS ||--o{ APPLICATIONS : "receives"
    PROFILES ||--o{ APPLICATIONS : "submits"
    CLUB_DOMAINS ||--o{ QUESTION_BANK_ITEMS : "stores"
    APPLICATIONS ||--o{ DRAWN_QUESTION_SETS : "locks_seed"
    DRIVE_ROUNDS ||--o{ DRAWN_QUESTION_SETS : "for_round"
    APPLICATIONS ||--o{ INTERVIEW_SLOTS : "scheduled_in"
    DRIVE_ROUNDS ||--o{ INTERVIEW_SLOTS : "hosts"
    APPLICATIONS ||--o{ EVALUATIONS : "scored_by"
    DRIVE_ROUNDS ||--o{ EVALUATIONS : "in_round"
    APPLICATIONS ||--o{ EVALUATOR_COI_FLAGS : "recusals"

    RECRUITMENT_DRIVES {
        uuid id PK
        uuid club_id FK
        text title
        text slug
        text status
        timestamptz opens_at
        timestamptz closes_at
        smallint max_roles_per_applicant
        text dual_role_offer_policy
        boolean anonymous_r1
        timestamptz dpdp_purge_due_at
    }

    FORMS {
        uuid id PK
        uuid club_id FK
        text owner_type
        uuid owner_id
        text title
    }

    FORM_FIELDS {
        uuid id PK
        uuid form_id FK
        uuid position_id FK
        text field_type
        text label
        boolean is_required
        jsonb options_json
        jsonb validation_json
        smallint sort_order
    }

    DRIVE_POSITIONS {
        uuid id PK
        uuid drive_id FK
        uuid club_id FK
        uuid domain_id FK
        text title
        smallint seats
        uuid target_role_id FK
        boolean open_to_all
        text[] allowed_campuses
        text[] allowed_branches
        smallint[] allowed_semesters
    }

    DRIVE_ROUNDS {
        uuid id PK
        uuid drive_id FK
        uuid position_id FK
        uuid club_id FK
        smallint round_number
        text name
        text mode
        text default_venue
        text default_meeting_url
        jsonb question_recipe_json
    }

    APPLICATIONS {
        uuid id PK
        uuid drive_id FK
        uuid position_id FK
        uuid club_id FK
        uuid applicant_user_id FK
        text status
        uuid current_round_id FK
        jsonb answers_json
        timestamptz late_override_until
        timestamptz offer_expires_at
        smallint manual_tiebreak_rank
        timestamptz submitted_at
    }

    QUESTION_BANK_ITEMS {
        uuid id PK
        uuid club_id FK
        uuid domain_id FK
        text prompt
        text reference_answer
        text difficulty
        text[] tags
        boolean is_active
    }

    DRAWN_QUESTION_SETS {
        uuid id PK
        uuid club_id FK
        uuid application_id FK
        uuid round_id FK
        smallint draw_version
        text seed
        boolean is_active
        boolean shortage_warning
        jsonb questions_snapshot_json
        text regenerate_reason
    }

    INTERVIEW_SLOTS {
        uuid id PK
        uuid club_id FK
        uuid application_id FK
        uuid round_id FK
        uuid applicant_user_id FK
        uuid interviewer_user_id FK
        text mode
        timestamptz starts_at
        timestamptz ends_at
        text venue_room
        text meeting_url
        boolean is_jitsi
        text status
        text reschedule_reason
    }

    EVALUATIONS {
        uuid id PK
        uuid club_id FK
        uuid application_id FK
        uuid round_id FK
        uuid evaluator_user_id FK
        smallint overall_score
        text verdict
        jsonb question_notes_json
        text private_comments
        timestamptz submitted_at
        timestamptz reopened_at
        text reopen_reason
    }
```

---

## 3. Complete Table Specifications (23 Phase 1A Tables)

### 3.1 Identity, Clubs & Communication

| Table | Key Columns & Constraints | Notes |
|---|---|---|
| `profiles` | `id uuid PK REFERENCES auth.users(id)`, `srn text`, `full_name text NOT NULL`, `email text NOT NULL`, `phone text`, `campus text CHECK (campus IN ('RR','EC'))`, `branch text`, `semester smallint CHECK (semester BETWEEN 1 AND 8)`, `avatar_url text`, `is_super_admin boolean DEFAULT false`, `is_banned boolean DEFAULT false`, `dpdp_consent_at timestamptz NOT NULL`, `anonymized_at timestamptz`, `created_at`, `updated_at` | Partial unique index `UNIQUE (srn) WHERE srn IS NOT NULL` (nullable only after DPDP anonymization). `srn` normalized uppercase via `CHECK (srn = upper(srn))`. |
| `clubs` | `id uuid PK`, `slug text UNIQUE NOT NULL`, `name text NOT NULL`, `tagline text`, `category text NOT NULL`, `campus text CHECK (campus IN ('RR','EC','BOTH'))`, `description text`, `vision text`, `logo_url text`, `banner_url text`, `accent_color text DEFAULT '#2563EB'`, `social_links_json jsonb DEFAULT '{}'`, `status text CHECK (status IN ('ACTIVE','SUSPENDED')) DEFAULT 'ACTIVE'`, `wizard_completed_at timestamptz`, `created_by uuid REFERENCES profiles(id)`, `created_at`, `updated_at` | `logo_url` & `banner_url` point to compressed WebP assets in Supabase Storage (`<=500 KB` / `<=800 KB`). |
| `club_domains` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `name text NOT NULL`, `slug text NOT NULL`, `description text`, `sort_order smallint DEFAULT 0`, `is_active boolean DEFAULT true`, `created_at` | `UNIQUE (club_id, slug)`. |
| `club_announcements` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `domain_id uuid REFERENCES club_domains(id) ON DELETE SET NULL`, `title text NOT NULL`, `body text NOT NULL`, `visibility text CHECK (visibility IN ('PUBLIC','MEMBERS_ONLY')) NOT NULL`, `created_by uuid REFERENCES profiles(id)`, `created_at`, `updated_at` | Powers public club feed and internal member feed (`DEC-041`). |
| `notifications` | `id uuid PK`, `user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`, `club_id uuid REFERENCES clubs(id) ON DELETE CASCADE`, `type text NOT NULL`, `title text NOT NULL`, `body text NOT NULL`, `action_url text`, `read_at timestamptz`, `created_at` | Primary `$0` notification channel (`DEC-012`). |

### 3.2 RBAC & Club Membership

| Table | Key Columns & Constraints | Notes |
|---|---|---|
| `club_roles` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `name text NOT NULL`, `slug text NOT NULL`, `rank smallint NOT NULL CHECK (rank BETWEEN 1 AND 100)`, `is_system boolean NOT NULL DEFAULT false`, `created_at` | `UNIQUE (club_id, slug)`. Seeded with 9 preset roles on club creation. Phase 1B custom roles insert rows with `is_system = false`. |
| `club_role_permissions` | `role_id uuid NOT NULL REFERENCES club_roles(id) ON DELETE CASCADE`, `permission_key text NOT NULL`, `PRIMARY KEY (role_id, permission_key)` | Flat permission model (`DEC-016`), no inheritance. |
| `club_members` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `user_id uuid NOT NULL REFERENCES profiles(id)`, `primary_domain_id uuid REFERENCES club_domains(id) ON DELETE SET NULL`, `status text CHECK (status IN ('ACTIVE','INACTIVE','ALUMNI','REMOVED')) NOT NULL DEFAULT 'ACTIVE'`, `joined_at timestamptz DEFAULT now()`, `updated_at` | `UNIQUE (club_id, user_id)`. Atomically upserted when an applicant accepts an offer (`DEC-035`). |
| `member_role_assignments` | `id uuid PK`, `club_member_id uuid NOT NULL REFERENCES club_members(id) ON DELETE CASCADE`, `club_role_id uuid NOT NULL REFERENCES club_roles(id) ON DELETE CASCADE`, `scope_domain_id uuid REFERENCES club_domains(id) ON DELETE CASCADE`, `assigned_by uuid REFERENCES profiles(id)`, `created_at` | Unique index on `(club_member_id, club_role_id, COALESCE(scope_domain_id, '00000000-0000-0000-0000-000000000000'::uuid))`. Supports multiple roles per member (`DEC-018`). |

### 3.3 Polymorphic Form Builder (Phase 1A + Phase 2 Events Ready)

| Table | Key Columns & Constraints | Notes |
|---|---|---|
| `forms` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `owner_type text CHECK (owner_type IN ('RECRUITMENT_DRIVE','EVENT')) NOT NULL`, `owner_id uuid NOT NULL`, `title text NOT NULL`, `description text`, `created_at`, `updated_at` | `UNIQUE (owner_type, owner_id)`. Polymorphic so Phase 2 Events reuse the exact builder (`DEC-042`). |
| `form_fields` | `id uuid PK`, `form_id uuid NOT NULL REFERENCES forms(id) ON DELETE CASCADE`, `position_id uuid REFERENCES drive_positions(id) ON DELETE CASCADE`, `field_type text CHECK (field_type IN ('SHORT_TEXT','PARAGRAPH','MCQ','CHECKBOXES','DROPDOWN','URL','DATETIME','LINEAR_SCALE')) NOT NULL`, `label text NOT NULL`, `help_text text`, `is_required boolean DEFAULT false`, `options_json jsonb`, `validation_json jsonb`, `sort_order smallint NOT NULL DEFAULT 0`, `created_at` | `position_id IS NULL` = Common Questions section; `position_id IS NOT NULL` = Role-specific section shown only when applicant selects that role (`DEC-024`). |

### 3.4 Recruitment Engine

| Table | Key Columns & Constraints | Notes |
|---|---|---|
| `recruitment_drives` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `title text NOT NULL`, `slug text NOT NULL`, `description text`, `status text CHECK (status IN ('DRAFT','OPEN','CLOSED','ARCHIVED')) NOT NULL DEFAULT 'DRAFT'`, `opens_at timestamptz`, `closes_at timestamptz`, `max_roles_per_applicant smallint NOT NULL DEFAULT 2 CHECK (max_roles_per_applicant >= 1)`, `dual_role_offer_policy text CHECK (dual_role_offer_policy IN ('ALLOW_MULTIPLE','PICK_ONE')) NOT NULL DEFAULT 'PICK_ONE'`, `anonymous_r1 boolean NOT NULL DEFAULT false`, `archived_at timestamptz`, `dpdp_purge_due_at timestamptz`, `created_by uuid REFERENCES profiles(id)`, `created_at`, `updated_at` | `UNIQUE (club_id, slug)`. When archived, `dpdp_purge_due_at = archived_at + interval '6 months'` (`DEC-039`). |
| `drive_positions` | `id uuid PK`, `drive_id uuid NOT NULL REFERENCES recruitment_drives(id) ON DELETE CASCADE`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `domain_id uuid NOT NULL REFERENCES club_domains(id)`, `title text NOT NULL`, `description text`, `seats smallint NOT NULL CHECK (seats >= 1)`, `target_role_id uuid NOT NULL REFERENCES club_roles(id)`, `open_to_all boolean NOT NULL DEFAULT false`, `allowed_campuses text[] DEFAULT '{}'`, `allowed_branches text[] DEFAULT '{}'`, `allowed_semesters smallint[] DEFAULT '{}'`, `sort_order smallint DEFAULT 0`, `created_at` | `target_role_id` defaults to club's `Member` role for atomic auto-conversion on offer accept (`DEC-035`). |
| `drive_rounds` | `id uuid PK`, `drive_id uuid NOT NULL REFERENCES recruitment_drives(id) ON DELETE CASCADE`, `position_id uuid NOT NULL REFERENCES drive_positions(id) ON DELETE CASCADE`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `round_number smallint NOT NULL CHECK (round_number >= 1)`, `name text NOT NULL`, `mode text CHECK (mode IN ('ASYNC_FORM','ONLINE','OFFLINE')) NOT NULL`, `default_venue text`, `default_meeting_url text`, `question_recipe_json jsonb`, `starts_at timestamptz`, `ends_at timestamptz`, `created_at` | `UNIQUE (position_id, round_number)`. `question_recipe_json` format: `{"easy": 2, "medium": 2, "hard": 1, "tags": ["dsa", "sql"]}`. |
| `round_evaluators` | `round_id uuid NOT NULL REFERENCES drive_rounds(id) ON DELETE CASCADE`, `user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `assigned_by uuid REFERENCES profiles(id)`, `created_at`, `PRIMARY KEY (round_id, user_id)` | Scopes Recruiter/Interviewer visibility strictly to assigned rounds (`DEC-017`). |
| `applications` | `id uuid PK`, `drive_id uuid NOT NULL REFERENCES recruitment_drives(id) ON DELETE CASCADE`, `position_id uuid NOT NULL REFERENCES drive_positions(id) ON DELETE CASCADE`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `applicant_user_id uuid NOT NULL REFERENCES profiles(id)`, `status text CHECK (status IN ('DRAFT','SUBMITTED','SHORTLISTED','WAITLISTED','OFFERED','ACCEPTED','DECLINED','REJECTED','WITHDRAWN')) NOT NULL DEFAULT 'DRAFT'`, `current_round_id uuid REFERENCES drive_rounds(id) ON DELETE SET NULL`, `answers_json jsonb NOT NULL DEFAULT '{}'`, `late_override_until timestamptz`, `late_override_by uuid REFERENCES profiles(id)`, `offer_expires_at timestamptz`, `manual_tiebreak_rank smallint`, `dpdp_consent_at timestamptz`, `submitted_at timestamptz`, `updated_at` | `UNIQUE (position_id, applicant_user_id)` prevents duplicate applications to the same role. |
| `question_bank_items` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `domain_id uuid NOT NULL REFERENCES club_domains(id) ON DELETE CASCADE`, `position_hint text`, `prompt text NOT NULL`, `reference_answer text NOT NULL`, `difficulty text CHECK (difficulty IN ('EASY','MEDIUM','HARD')) NOT NULL`, `tags text[] NOT NULL DEFAULT '{}'`, `is_active boolean NOT NULL DEFAULT true`, `created_by uuid REFERENCES profiles(id)`, `created_at`, `updated_at` | **Zero direct `SELECT` for Interviewers or Applicants** (`DEC-028`). GIN index on `tags`. |
| `drawn_question_sets` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE`, `round_id uuid NOT NULL REFERENCES drive_rounds(id) ON DELETE CASCADE`, `draw_version smallint NOT NULL DEFAULT 1`, `seed text NOT NULL`, `is_active boolean NOT NULL DEFAULT true`, `shortage_warning text`, `questions_snapshot_json jsonb NOT NULL`, `drawn_by uuid REFERENCES profiles(id)`, `regenerate_reason text`, `created_at` | `UNIQUE (application_id, round_id, draw_version)` + partial unique index `(application_id, round_id) WHERE is_active = true`. Snapshots drawn prompt + reference answer so editing the bank never mutates past interviews. |
| `interview_slots` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE`, `round_id uuid NOT NULL REFERENCES drive_rounds(id) ON DELETE CASCADE`, `applicant_user_id uuid NOT NULL REFERENCES profiles(id)`, `interviewer_user_id uuid NOT NULL REFERENCES profiles(id)`, `mode text CHECK (mode IN ('ONLINE','OFFLINE')) NOT NULL`, `starts_at timestamptz NOT NULL`, `ends_at timestamptz NOT NULL`, `venue_room text`, `meeting_url text`, `is_jitsi boolean NOT NULL DEFAULT false`, `status text CHECK (status IN ('SCHEDULED','RESCHEDULE_REQUESTED','COMPLETED','CANCELLED')) NOT NULL DEFAULT 'SCHEDULED'`, `reschedule_reason text`, `created_at`, `updated_at` | `CHECK (ends_at > starts_at)`. Protected by **GIST exclusion constraints** below — physically impossible to double-book an interviewer or candidate! |
| `evaluations` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE`, `round_id uuid NOT NULL REFERENCES drive_rounds(id) ON DELETE CASCADE`, `evaluator_user_id uuid NOT NULL REFERENCES profiles(id)`, `overall_score smallint NOT NULL CHECK (overall_score BETWEEN 1 AND 10)`, `verdict text CHECK (verdict IN ('PASS','FAIL')) NOT NULL`, `question_notes_json jsonb DEFAULT '{}'`, `private_comments text`, `submitted_at timestamptz`, `reopened_at timestamptz`, `reopen_reason text`, `reopened_by uuid REFERENCES profiles(id)`, `created_at`, `updated_at` | `UNIQUE (application_id, round_id, evaluator_user_id)`. Blind scoring RLS checks `submitted_at IS NOT NULL` (`DEC-033`). |
| `evaluator_coi_flags` | `id uuid PK`, `club_id uuid NOT NULL REFERENCES clubs(id) ON DELETE CASCADE`, `application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE`, `evaluator_user_id uuid NOT NULL REFERENCES profiles(id)`, `reason text NOT NULL`, `created_at` | `UNIQUE (application_id, evaluator_user_id)`. Immediately blocks evaluator access to the flagged candidate. |

### 3.5 Audit Trail & `$0` Rate Limiting

| Table | Key Columns & Constraints | Notes |
|---|---|---|
| `audit_logs` | `id uuid PK`, `club_id uuid REFERENCES clubs(id) ON DELETE SET NULL`, `actor_user_id uuid NOT NULL REFERENCES profiles(id)`, `impersonated_user_id uuid REFERENCES profiles(id)`, `action text NOT NULL`, `target_type text NOT NULL`, `target_id uuid`, `diff_json jsonb DEFAULT '{}'`, `ip_hash text`, `created_at timestamptz NOT NULL DEFAULT now()` | **Append-only:** `REVOKE UPDATE, DELETE ON audit_logs FROM authenticated, anon`. |
| `rate_limit_buckets` | `bucket_key text PRIMARY KEY`, `window_start timestamptz NOT NULL`, `hit_count integer NOT NULL DEFAULT 1` | **`UNLOGGED` table** (zero WAL overhead, fast upserts for `$0` login/signup/submit/impersonation throttling). |

---

## 4. Database-Enforced Integrity Constraints & Triggers

1. **Zero-Race Double-Booking Prevention (`btree_gist` exclusion constraints on `interview_slots`):**
   - Prevents **interviewer overlap** across any club/drive:
     `EXCLUDE USING gist (interviewer_user_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status = 'SCHEDULED')`
   - Prevents **candidate overlap** across multiple applied roles or clubs:
     `EXCLUDE USING gist (applicant_user_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status = 'SCHEDULED')`
2. **Last Co-Head Invariant Trigger (`DEC-019`):**
   - `BEFORE DELETE OR UPDATE` trigger on `member_role_assignments` and `club_members` verifies that removing a Co-Head assignment (`rank = 100`) or changing a Co-Head's status away from `ACTIVE` leaves `>= 1` other active Co-Head in that club (bypassed only via the atomic `transfer_club_ownership()` SQL function or Super-Admin override session variable).
3. **Atomic Offer Acceptance Transaction (`DEC-035`):**
   - Executed in a single `BEGIN ... COMMIT` transaction locking the candidate's applications `FOR UPDATE`: checks offer validity/expiry, updates `status = 'ACCEPTED'`, upserts `club_members (status = 'ACTIVE', primary_domain_id = position.domain_id)` + `member_role_assignments (target_role_id)`, auto-declines sibling club offers if `dual_role_offer_policy = 'PICK_ONE'`, and inserts `audit_logs`.

---

## 5. Performance-Optimized RLS & Indexing Plan

### 5.1 Non-Exposed `private` Schema Helpers
To avoid per-row function overhead and RLS recursion (per Supabase Postgres best practices), complex authorization checks live in a `private` schema (`SECURITY DEFINER`, `SET search_path = ''`, direct execution revoked from `PUBLIC, anon, authenticated, service_role`):
- `private.has_club_permission(p_club_id uuid, p_perm text, p_domain_id uuid DEFAULT NULL) returns boolean`
- `private.is_active_drive_applicant(p_drive_id uuid) returns boolean`
- `private.is_assigned_evaluator(p_application_id uuid, p_round_id uuid) returns boolean`
- `private.has_submitted_evaluation(p_application_id uuid, p_round_id uuid) returns boolean`

All RLS policies wrap `auth.uid()` in `(select auth.uid())` for Postgres initPlan caching.

### 5.2 Critical Indexes

| Table | Index | Purpose |
|---|---|---|
| `club_members` | `(user_id, club_id) WHERE status = 'ACTIVE'` | Instant RLS membership & permission lookup |
| `member_role_assignments` | `(club_member_id, club_role_id, scope_domain_id)` | Fast permission union + rank calculation |
| `applications` | `(drive_id, applicant_user_id) WHERE status <> 'WITHDRAWN'` | Fast active-applicant COI block (`DEC-028`) |
| `applications` | `(position_id, status, submitted_at)` | Fast pipeline filtering, funnel counts & tie-breakers |
| `question_bank_items` | `(club_id, domain_id, difficulty) WHERE is_active = true` + `GIN (tags)` | Fast deterministic question set draw |
| `evaluations` | `(application_id, round_id, evaluator_user_id)` | Fast blind-scoring check & leaderboard aggregation |
| `interview_slots` | `(interviewer_user_id, starts_at)` + `(applicant_user_id, starts_at)` | Fast interviewer schedule & candidate dashboard |
| `notifications` | `(user_id, created_at DESC) WHERE read_at IS NULL` | Instant unread badge & inbox |
| `audit_logs` | `(club_id, created_at DESC)` + `(created_at DESC)` | Club & global Super-Admin audit viewers |

---

## 6. Storage Budget Forecast (`$0` Supabase Free Tier = 500 MB DB / 1 GB Storage)

| Resource | 1-Year PESU Estimate (30 clubs, 2 drives/yr, 1,000 applicants/drive) | Free Tier Cap | Headroom |
|---|---|---|---|
| **Applications & JSONB answers** | ~30,000 rows × 2.5 KB ≈ **75 MB** | 500 MB DB | Plenty |
| **Evaluations, Slots, Drawn Sets, Audit Logs** | ~120,000 rows × 0.8 KB ≈ **95 MB** (incl. B-tree/GIST indexes) | 500 MB DB | Plenty |
| **Total Postgres DB (Year 1)** | **~180 MB** (further reduced by 6-month DPDP anonymization) | **500 MB** | **~64% free** |
| **Supabase Storage (Club logos <=500 KB, banners <=800 KB)** | 30 clubs × 1.3 MB ≈ **39 MB** (+ avatars ~40 MB) = **~80 MB** | **1 GB** | **~92% free** |

---

## 7. Phase 2 Schema Extension Preview (Not Migrated in Phase 1A)

Because Phase 1A already uses polymorphic `forms(owner_type, owner_id)` and reserves `event.manage` + `finance.*` RBAC permissions, Phase 2 adds only **5 additive tables** with zero breaking migrations:
1. `events` (`id`, `club_id`, `title`, `visibility`, `starts_at`, `ends_at`, `venue`, `capacity`, `budget_limit numeric(12,2)`) -> links to `forms` with `owner_type = 'EVENT'`.
2. `event_registrations` (`id`, `event_id`, `user_id`, `answers_json`, `qr_token`, `checked_in_at`, `certificate_issued_at`).
3. `event_tasks` (`id`, `event_id`, `assigned_member_id`, `title`, `is_completed`, `due_at`).
4. `finance_transactions` (`id`, `club_id`, `event_id?`, `type` [`INCOME`|`EXPENSE`], `category`, `amount numeric(12,2)`, `receipt_url`, `status` [`PENDING_APPROVAL`|`APPROVED`|`REJECTED`|`REIMBURSED`], `requested_by`, `approved_by`).
5. `member_activity_logs` (`id`, `club_member_id`, `event_id?`, `type`, `points`, `recorded_by`, `created_at`).
