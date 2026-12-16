# User Roles & Permissions Matrix (RBAC)
## PES University Club Management & Recruitment Portal

- **Version:** 1.0
- **Date:** 2026-12-15
- **Decision Reference:** `DEC-013` – `DEC-020`, `DEC-028`, `DEC-033`, `DEC-037`, `DEC-040` – `DEC-043`

---

## 1. Multi-Tenant Role Architecture

Every user has **one global PESU account** (`users`) and can simultaneously hold:
- **Platform flag:** `is_super_admin` (boolean, platform-wide).
- **Zero or more club memberships (`club_members`):** Independent per `club_id` with status (`ACTIVE` | `INACTIVE` | `ALUMNI` | `REMOVED`).
- **One or more role assignments (`member_role_assignments`) inside each active club:** Each assignment links `(club_member_id, club_role_id, scope_domain_id?)`.

### Effective Permission Resolution (`DEC-017`, `DEC-018`)
1. Only `club_members.status = 'ACTIVE'` grants club permissions (`INACTIVE`, `ALUMNI`, and `REMOVED` resolve to zero club permissions).
2. **Additive union:** Effective permissions inside `club_id` = union of all permissions across all assigned roles in that club, retaining each assignment's `scope_domain_id` (`NULL` = club-wide; non-null = restricted to that domain).
3. **Effective hierarchy rank:** `max(role.rank)` across the user's active role assignments in that club.
4. **Custom-Role Future-Proofing (`DEC-016`):** Preset roles and Phase 1B custom roles live in the exact same flat tables (`club_roles` + `club_role_permissions`). No role inheritance trees exist—Phase 1B custom roles clone a preset's flat checkboxes and assign a numeric `rank < actor.max_rank`.

---

## 2. Role Hierarchy (Preset Roles)

| Role | Scope Layer | Rank | Max per Club | Phase 1A Active? | Purpose |
|---|---|---|---|---|---|
| **Platform Super-Admin** | Platform | Global | Restricted | Yes | Provision clubs, emergency Head override, user moderation/password reset, global audit log, guarded impersonation. |
| **Head / Co-Head** | Club-wide | `100` | `>= 1` (multiple Co-Heads allowed) | Yes | Full club control, ownership transfer, club deletion/suspension request, Co-Head promotion. |
| **Vice-Head** | Club-wide | `80` | Unlimited | Yes | Full operational control except club deletion, ownership transfer, and modifying rank >= 80 roles. |
| **Domain Lead** | Domain-scoped | `60` | Unlimited | Yes | Runs recruitment drives, forms, question banks, scheduling, evaluation, decisions & exports for assigned domain(s). |
| **Event Manager** | Club / Event | `50` | Unlimited | Reserved (Phase 2) | Manages events, registrations, QR attendance, tasks, certificates. |
| **Treasurer** | Club-wide | `50` | Unlimited | Reserved (Phase 2) | Manages record-keeping ledger, budgets, expense approvals, reimbursements, financial reports. |
| **Recruiter / Interviewer** | Assigned Round/Candidates | `40` | Unlimited | Yes | Allots/re-allots slots to assigned candidates, draws randomized question sets, scores interviews, flags COI. |
| **Core Member** | Club-wide | `30` | Unlimited | Yes | Internal club directory, internal announcements, member profile. |
| **Member** | Club-wide | `20` | Unlimited | Yes | Basic member directory, internal announcements, own profile. |
| **Applicant / Guest** | Self / Public | `0` | N/A | Yes | Browse public clubs/drives, submit/edit own applications, request reschedule, accept/decline own offers. |

---

## 3. Granular Permission Registry

| Permission Key | Scope Type | Phase | Audited? | Description |
|---|---|---|---|---|
| `club.ownership.transfer` | Club | 1A | Yes | Promote Co-Head, step down (if >= 2 Co-Heads), or atomically transfer last Co-Head ownership (requires password confirmation). |
| `club.settings.edit` | Club | 1A | Yes | Edit 5-step wizard data: name, vision, logo/banner, socials, domains, accent theme color. |
| `club.announcements.manage` | Club | 1A | No | Create/edit/delete public and members-only club announcements. |
| `club.roles.manage` | Club | 1A/1B | Yes | Assign/revoke roles (strictly `rank < actor.max_rank`); create/edit custom roles in Phase 1B. |
| `club.members.manage` | Club | 1A | Yes | Add members manually, edit domains, change status (`ACTIVE`/`INACTIVE`/`ALUMNI`/`REMOVED`). |
| `club.directory.view` | Club | 1A | No | View internal club member directory and internal announcements. |
| `drive.manage` | Club / Domain | 1A | Yes (publish/close/override) | Create/edit/duplicate/publish/close/archive drives, positions, forms, round pipelines, deadline overrides. |
| `question_bank.manage` | Club / Domain | 1A | Yes (delete/regenerate) | Browse, create, edit, tag, and delete questions & reference answers in the domain's question bank. |
| `applicant.view` | Club / Domain / Assigned | 1A | No | View applicant profiles and form responses (masked in Round 1 if anonymous screening enabled). |
| `applicant.export` | Club / Domain | 1A | **Yes (Mandatory)** | Export applicant CSVs and 1-click copy applicant emails/phone numbers for WhatsApp/Gmail. |
| `interview.schedule.all` | Club / Domain | 1A | No | Create/reassign interview slots and swap interviewers for any candidate in scope. |
| `interview.schedule.assigned` | Assigned Candidates | 1A | No | Allot/re-allot slots (with conflict checks) strictly for candidates assigned to the interviewer (`DEC-037`). |
| `interview.evaluate` | Assigned Round/Candidates | 1A | Yes (reopen/COI/regen) | Draw locked randomized question set for assigned candidate, view live cockpit, submit 1–10 + Pass/Fail scorecard, flag COI. |
| `decision.finalize` | Club / Domain | 1A | **Yes (Mandatory)** | Bulk shortlist, waitlist, reject, issue/revoke offers, manual tie-break, reopen locked scorecards. |
| `audit.view` | Club | 1A | No | View club-scoped immutable audit log (cannot view other clubs' logs). |
| `event.manage` | Club / Event | **Phase 2** | Yes (delete) | Create/manage events, reuse form builder, tasks, QR check-in, certificates. |
| `finance.view` | Club | **Phase 2** | No | View club ledger, event budgets vs actuals, and financial summaries. |
| `finance.manage` | Club | **Phase 2** | Yes | Record income/expenses, upload receipts, submit reimbursement requests. |
| `finance.approve` | Club | **Phase 2** | **Yes (Mandatory)** | Approve/reject expense requests above threshold and mark reimbursements settled. |

---

## 4. Complete Role × Permission Matrix

**Legend:** `Club` = Club-wide access | `Domain` = Scoped to assigned domain(s) | `Assigned` = Scoped strictly to assigned round/candidates | `Self` = Own records only | `P2` = Reserved for Phase 2 | `—` = Denied

| Permission Key | Co-Head (100) | Vice-Head (80) | Domain Lead (60) | Event Mgr (50) | Treasurer (50) | Interviewer (40) | Core (30) | Member (20) | Applicant (0) |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `club.ownership.transfer` | **Club** | — | — | — | — | — | — | — | — |
| `club.settings.edit` | **Club** | **Club** | — | — | — | — | — | — | — |
| `club.announcements.manage` | **Club** | **Club** | **Domain** | **P2** | — | — | — | — | — |
| `club.roles.manage` | **Club** (`<100` + Co-Head*) | **Club** (`<80`) | — | — | — | — | — | — | — |
| `club.members.manage` | **Club** | **Club** (`<80`) | — | — | — | — | — | — | — |
| `club.directory.view` | **Club** | **Club** | **Club** | **Club** | **Club** | **Club** | **Club** | **Club** | — |
| `drive.manage` | **Club** | **Club** | **Domain** | — | — | — | — | — | — |
| `question_bank.manage` | **Club** | **Club** | **Domain** | — | — | — | — | — | — |
| `applicant.view` | **Club** | **Club** | **Domain** | — | — | **Assigned** | — | — | **Self** |
| `applicant.export` | **Club** | **Club** | **Domain** | — | — | — | — | — | — |
| `interview.schedule.all` | **Club** | **Club** | **Domain** | — | — | — | — | — | — |
| `interview.schedule.assigned` | **Club** | **Club** | **Domain** | — | — | **Assigned** | — | — | — |
| `interview.evaluate` | **Club** | **Club** | **Domain** | — | — | **Assigned** | — | — | — |
| `decision.finalize` | **Club** | **Club** | **Domain** | — | — | — | — | — | — |
| `audit.view` | **Club** | **Club** | — | — | — | — | — | — | — |
| `event.manage` | **P2 (Club)** | **P2 (Club)** | **P2 (Domain)** | **P2 (Club)** | — | — | — | — | — |
| `finance.view` | **P2 (Club)** | **P2 (Club)** | — | — | **P2 (Club)** | — | — | — | — |
| `finance.manage` | **P2 (Club)** | — | — | — | **P2 (Club)** | — | — | — | — |
| `finance.approve` | **P2 (Club)** | — | — | — | **P2 (Club)** | — | — | — | — |

*\*Co-Head promotion requires password re-confirmation and obeys the `>= 1 active Co-Head` club invariant (`DEC-019`).*

---

## 5. Non-Negotiable Security Invariants (Backend + Postgres RLS)

> [!CAUTION]
> UI hiding is strictly cosmetic. Every rule below is enforced in **both** TypeScript Server Action guards **and** Postgres Row-Level Security (RLS) policies, verified by automated cross-tenant tests before launch (`DEC-040`).

### 5.1 Request Authorization Pipeline

```mermaid
flowchart LR
    Req["Server Action / Route"] --> Auth["Verify Supabase JWT Session"]
    Auth --> Imp{"Signed Impersonation Cookie?"}
    Imp -- Yes --> ImpChk["Validate HMAC + 30m TTL + Target != SuperAdmin"]
    Imp -- No --> Actor["effectiveUser = authUser"]
    ImpChk --> Eff["effectiveUser = targetUser\nrealActor = superAdmin"]
    Actor --> Rate["Rate Limit Check"]
    Eff --> Rate
    Rate --> Zod["Zod Input Validation"]
    Zod --> COI{"Active Applicant in Drive?"}
    COI -- Yes --> DenyCOI["403 Forbidden (COI Isolation)"]
    COI -- No --> RBAC["Assert Permission + Rank + Domain/Round Scope"]
    RBAC -- Denied --> Deny["403 Forbidden"]
    RBAC -- Allowed --> DB["Drizzle Query / Postgres RLS"]
    DB --> Audit{"Audited Action?"}
    Audit -- Yes --> Log["Insert Immutable Audit Log\n(actor_id + impersonated_user_id)"]
    Audit -- No --> Done["200 OK"]
    Log --> Done
```

### 5.2 Anti-Escalation Rules
1. **Strict Rank Ceiling:** Actor `A` can assign, revoke, or modify role `R` ONLY if `R.rank < A.effective_rank` (except `Co-Head` promoting/transferring `Co-Head` with password confirmation).
2. **Strict Permission Subset:** When creating/editing a custom role (Phase 1B), `new_role.permissions ⊆ A.effective_permissions`.
3. **Cannot Remove/Demote Peer or Superior:** A Vice-Head (`80`) cannot remove or alter another Vice-Head (`80`) or Co-Head (`100`).
4. **Last Co-Head Protection:** A database trigger / transactional check blocks removing, deactivating, or demoting a Co-Head if `COUNT(active Co-Heads in club) <= 1`, unless executed via the atomic `transfer_ownership()` transaction or by a Platform Super-Admin.

### 5.3 Question Bank & Active-Applicant COI Isolation (`DEC-028`)
- **Rule:** If `effective_user_id` has ANY row in `applications` for `drive_id` with `status != 'WITHDRAWN'`, that user is **hard-blocked** from reading or mutating `question_bank_items`, `drawn_question_sets`, other applicants' `applications`, `evaluations`, or `interview_slots` belonging to that `drive_id`—even if they are a Core Member, Interviewer, or Domain Lead in that club.
- **Interviewer Isolation:** Interviewers (`rank = 40`) have ZERO `SELECT` access to `question_bank_items` directly. When they click **"Draw Question Set"**, a privileged server function draws the questions using the deterministic seed and writes a snapshot into `drawn_question_sets` scoped to `(application_id, round_id)`. The interviewer ONLY reads their assigned `drawn_question_sets`.

### 5.4 Blind Scoring & Recusal (`DEC-033`)
- **Multi-Panelist Blindness:** On `evaluations`, an Interviewer can `SELECT` sibling panelists' scorecards for `(application_id, round_id)` **only after** they have submitted their own scorecard (`submitted_at IS NOT NULL`) for that `(application_id, round_id)`.
- **Anonymous Round 1 Screening:** When `drive.anonymous_r1 = true`, Round 1 API responses and views strip `full_name`, `srn`, `email`, and `phone`, returning `Candidate #A104` until the candidate advances to Round 2 (note: reviewers are warned that external resume/GitHub URLs may still contain names).
- **COI Recusal:** Clicking **"Flag Conflict of Interest"** inserts a row in `evaluator_coi_flags`, removes the interviewer from the candidate's slot/round assignment, denies future access to that application, and sends an in-app alert to the Domain Lead.

### 5.5 Super-Admin Impersonation Guardrails (`DEC-014`)
1. Only `users.is_super_admin = true` can start impersonation.
2. **Forbidden Targets:** Cannot impersonate another Super-Admin or a banned/anonymized user.
3. **Privilege Downgrade:** While impersonating, the session executes strictly with the **target user's permissions** (Super-Admin bypasses are disabled during impersonation, except for the `/api/admin/impersonation/exit` endpoint).
4. **Blocked Sensitive Actions During Impersonation:** Password change, DPDP account deletion, and Co-Head ownership transfer are **hard-blocked** while impersonating.
5. **Session & UI Controls:** 30-minute max TTL in HMAC-signed `HttpOnly` cookie; persistent non-dismissible red banner across every page showing `IMPERSONATING: <Name> (<SRN>) — [Exit]`.
6. **Dual-Actor Audit Trail:** Impersonation start, impersonation end, and every audited write performed while impersonating log both `actor_user_id` (the real Super-Admin) and `impersonated_user_id` (the target user).

---

## 6. Immutable Audit Log Event Catalog (`DEC-020`)

The `audit_logs` table is **append-only** (no `UPDATE` or `DELETE` grants for application roles).

| Category | Action Keys Logged | Metadata Captured |
|---|---|---|
| **Super-Admin** | `admin.club.create`, `admin.club.suspend`, `admin.head.override`, `admin.user.ban`, `admin.user.password_reset`, `admin.impersonation.start`, `admin.impersonation.end` | `actor_id`, target club/user, reason, IP hash, timestamp |
| **RBAC & Members** | `rbac.role.assign`, `rbac.role.revoke`, `rbac.role.create`, `rbac.role.update`, `club.ownership.transfer`, `club.cohead.promote`, `member.add`, `member.status_change`, `member.remove` | `club_id`, `actor_id`, `impersonated_user_id?`, target member, before/after JSON |
| **Recruitment Integrity** | `drive.publish`, `drive.deadline_override`, `question_set.regenerate`, `evaluation.reopen`, `evaluation.coi_flag`, `decision.bulk_update`, `offer.issue`, `offer.accept`, `offer.decline` | `club_id`, `drive_id`, `application_id`, reason (where required), old/new state |
| **PII & DPDP Privacy** | `applicant.export_csv`, `applicant.copy_contacts`, `dpdp.data_export`, `dpdp.account_delete`, `dpdp.drive_anonymize` | `club_id`, `actor_id`, filter/row count exported, timestamp |
