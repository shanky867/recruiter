# UI Flows & Wireframe Descriptions
## PES University Club Management & Recruitment Portal

- **Version:** 1.0
- **Date:** 2026-12-15
- **Design Direction:** Desktop-first (`>=1280px` high-density operational layouts), cleanly responsive on mobile for public Club Pages, Application Forms, and the Student Dashboard; Dark Mode toggle; WCAG-checked per-club Accent Color; English only (`DEC-041`).
- **Decision Reference:** `DEC-008` – `DEC-041`

---

## 1. Global App Shell & Navigation Map

Every authenticated route shares a thin top bar (`56px`) plus an optional sticky crimson **Impersonation Guard Banner** (`36px`, non-dismissible) whenever a Super-Admin impersonates a user:

```text
+----------------------------------------------------------------------------------+
| [RED BANNER - ONLY WHEN IMPERSONATING]                                           |
| IMPERSONATING: Aditi Rao (PES1UG24CS042) · 24m left          [ Exit Impersonate ]|
+----------------------------------------------------------------------------------+
| PESU Clubs  [ Global Search: clubs, drives... ]   [Clubs] [My Dashboard]         |
|             [My Clubs v]  [Admin*]   [Bell (3)]   [Dark/Light]   [Avatar / Menu] |
+----------------------------------------------------------------------------------+
```
*\*`Admin` link renders only when `isSuperAdminEffective === true`.*

### Route Map by Role

| Area | Routes | Access Gate |
|---|---|---|
| **Public & Auth** | `/`, `/clubs`, `/c/[slug]`, `/c/[slug]/drives/[driveSlug]`, `/login`, `/signup` | Public (Apply CTA prompts login) |
| **Student Hub** | `/dashboard`, `/dashboard/applications/[id]`, `/dashboard/notifications`, `/dashboard/privacy` | Any signed-in PESU user |
| **Club Workspace** | `/club/[slug]/wizard`, `/club/[slug]/overview`, `/club/[slug]/members`, `/club/[slug]/drives`, `/club/[slug]/drives/[driveId]/*`, `/club/[slug]/question-bank`, `/club/[slug]/interviews`, `/club/[slug]/audit` | Active `club_members` + per-route permission check |
| **Super-Admin** | `/admin` (Tabs: Clubs, Users & Password Reset, Global Audit Log) | `isSuperAdminEffective === true` |

---

## 2. End-to-End Core User Journey

```mermaid
flowchart LR
    A["1. Student Signs Up\n(Email + Password + Unique SRN\n+ Campus/Branch/Sem + DPDP)"] --> B["2. Browses /clubs\n& Opens Club Drive"]
    B --> C["3. Picks up to Max Roles\n(Hard Eligibility Checked)\n& Submits Form (Autosaved)"]
    C --> D["4. Lead Screens R1\n(Optional Anonymous Mode)\n& Bulk Shortlists to R2"]
    D --> E["5. Interviewer Allots Slot\n(Meet URL / Jitsi / Room)\nConflict-Checked by Postgres"]
    E --> F{"Candidate Available?"}
    F -- No --> G["Candidate Clicks\nUnavailable + Reason\n-> Interviewer Re-Allots"]
    G --> E
    F -- Yes --> H["6. Live Interview Cockpit\nDraw Locked Seeded Set\nScore 1-10 + Pass/Fail"]
    H --> I["7. Leaderboard & Tie-Break\nLead Issues Bulk Offers\n& Copies WhatsApp Contacts"]
    I --> J["8. Student Clicks Accept\nAtomic Club Member Row\nCreated in Domain"]
```

---

## 3. Key Screen Wireframes (Desktop-First)

### 3.1 Public Club Directory (`/clubs`) & Club Page (`/c/[slug]`)
- **Directory (`/clubs`):** Top filter bar (`Search`, `Campus: All | RR | EC`, `Category`, toggle `Open Drives Only`) over a 3-column card grid showing Club Logo, Campus badge, Category, short tagline, and a prominent `Recruiting Now (N roles)` pill tinted with the club's accent color.
- **Club Landing Page (`/c/[slug]`):** Full-width compressed banner (`1600×480` aspect) with overlaid logo, club name, campus badge, social links, Vision/About section, Domains list, Public Announcements feed, and **Open Recruitment Drives** cards with live countdown to deadline and `Apply Now` CTA.

---

### 3.2 5-Step Club Setup Wizard (`/club/[slug]/wizard`)
*Gate: `club.settings.edit` (Co-Head / Vice-Head). Reusable later as Club Settings.*

```text
+----------------------------------------------------------------------------------+
| Setup Wizard: ACM PESU                                    [Save & Exit]          |
| (1) Basics  ──► (2) Story  ──► (3) Media  ──► (4) Domains & Links ──► (5) Theme  |
+------------------------------------------------------+---------------------------+
| STEP 5: BRAND THEME                                  | LIVE PUBLIC CARD PREVIEW  |
|                                                      | +-----------------------+ |
| Accent Color:  [ #2563EB ]  (Color Picker + Presets) | | [Banner Preview]      | |
| Contrast Check: [OK] WCAG AA 5.1:1 (White text)      | | [Logo] ACM PESU       | |
| (If low contrast -> auto-switches button text color) | | RR Campus · Tech      | |
|                                                      | | [ Apply to Drive ]    | |
|             [ <- Back ]   [ Complete Setup -> ]      | +-----------------------+ |
+------------------------------------------------------+---------------------------+
```
- **Step 3 (Media):** Drag-drop zone runs client-side `<canvas>` WebP compression automatically and displays compressed output size (`Logo: 142 KB / 500 KB max`, `Banner: 310 KB / 800 KB max`) before uploading to Supabase Storage.

---

### 3.3 Applicant Application Flow (`/c/[slug]/drives/[driveSlug]/apply`)
*Gate: Signed-in PESU user. Mobile-usable single-column centered form (`max-w-3xl`).*
- **Header:** Drive title, deadline countdown, `Max roles: 2`, and live autosave indicator (`Draft saved locally & to server · 12:04 PM`).
- **Step A — Choose Positions:** Checkbox cards for each open position.
  - Eligible positions: selectable.
  - Ineligible positions: greyed out with exact reason badge (`Requires: RR Campus · Sem 3–6`, `Hard Block` per `DEC-022`).
- **Step B — Common Questions:** Renders all `position_id IS NULL` fields.
- **Step C — Role-Specific Sections:** Dynamically expands one section per selected position (`Backend Engineer Questions`, `Design Questions`).
- **URL Fields (Resume / Portfolio):** Inline validation requires `https://` and shows clickable preview test link.
- **Footer:** DPDP consent notice checkbox + `[ Save Draft ]` + `[ Submit Application ]`.
- **Edit-Before-Deadline State:** Returning before `closes_at` (while still in Round 1) opens answers in editable mode with an `Editable until Dec 28, 11:59 PM` banner; after deadline or once shortlisted, displays read-only answers with a lock badge (unless Lead granted a `late_override_until`).

---

### 3.4 Student Applicant Dashboard (`/dashboard`)
*Gate: Signed-in PESU user. Mobile-usable.*

```text
+----------------------------------------------------------------------------------+
| My Applications (2)   |   Notifications (3 unread)   |   Privacy & Data (DPDP)   |
+----------------------------------------------------------------------------------+
| [ACTIVE OFFER CARD - Highlighted]                                                |
| ACM PESU — Backend Engineer (Spring '27)           Offer expires in 2d 4h        |
| Policy: Pick-One (accepting declines other ACM offers)                           |
|                                         [ Decline ]   [ Accept Offer & Join -> ] |
+----------------------------------------------------------------------------------+
| ACM PESU — AI/ML Engineer                                                        |
| (●) Applied ──► (●) R1 Screened ──► (◉) R2 Tech Interview ──► ( ) Result         |
| +------------------------------------------------------------------------------+ |
| | YOUR INTERVIEW SLOT                                                          | |
| | Sat, Jan 9 · 3:00 PM – 3:30 PM · ONLINE (Google Meet)                        | |
| | [ Join Meeting -> ]           [ Unavailable — Request New Slot ]             | |
| +------------------------------------------------------------------------------+ |
+----------------------------------------------------------------------------------+
```
- Clicking **`Unavailable — Request New Slot`** opens a compact modal requiring a reason (e.g., *"Lab exam at 3 PM"*), sets slot status to `RESCHEDULE_REQUESTED`, and notifies the assigned interviewer.
- **`Privacy & Data (DPDP)` tab (`/dashboard/privacy`):** Shows consent timestamp, **`[ Download My Data (JSON) ]`**, and **`[ Delete My Account ]`** (blocked with clear notice while Super-Admin impersonating; requires password confirmation and explains PII anonymization).

---

### 3.5 Drive Builder: Form Builder & Round Pipeline (`/club/[slug]/drives/[driveId]/builder`)
*Gate: `drive.manage` (Club or Domain scoped). Desktop-first 2-pane editor.*

```text
+----------------------------------------------------------------------------------+
| Spring '27 Recruitment  [DRAFT]   [Duplicate Drive]  [Preview]  [ Publish Drive ]|
| Tabs: [Settings & Positions] [Form Builder*] [Round Pipelines] [Applicants] [Analytics]
+----------------------------+-----------------------------------------------------+
| FIELD PALETTE & SECTIONS   | FORM CANVAS (Drag-and-Drop via @dnd-kit)            |
|                            |                                                     |
| Section Scope:             | ── Common Questions ──────────────────────────────  |
| (*) Common Questions       | [::] 1. Resume Link (Google Drive)  [URL] [Req] [x] |
| ( ) Backend Engineer       | [::] 2. Why this club?        [Paragraph] [Req] [x] |
| ( ) UI/UX Designer         |                                                     |
|                            | ── Backend Engineer Questions ────────────────────  |
| + Add Field:               | [::] 3. GitHub Profile URL          [URL] [Req] [x] |
| [Short Text] [Paragraph]   | [::] 4. Comfort with SQL (1-5)    [Scale] [Opt] [x] |
| [MCQ]        [Checkboxes]  |                                                     |
| [Dropdown]   [URL / Link]  |   (Clicking any field opens inline validation &     |
| [Date/Time]  [Linear Scale]|    options inspector right inside the card)         |
+----------------------------+-----------------------------------------------------+
```
- **`Round Pipelines` tab:** Selector for Drive Default Template vs per-position overrides. Each round card configures Name, Mode (`ASYNC_FORM` | `ONLINE` | `OFFLINE`), Default Venue/Room or Default Meet URL, Assigned Evaluators multi-select, and **Question Draw Recipe** (`Easy: 2, Medium: 2, Hard: 1, Tags: [dsa, sql]`) with a **live bank supply meter** (`Bank has: 6 Easy, 4 Medium, 1 Hard — [OK]`, or amber warning if short).

---

### 3.6 Live Interviewer Cockpit (`/club/[slug]/interviews/[applicationId]/[roundId]`)
*Gate: `interview.evaluate` (Assigned round + NOT an active applicant in drive + no COI flag). Desktop-first 50/50 split screen.*

```text
+----------------------------------------------------------------------------------+
| <- Back to My Queue   |  R2: Technical Interview · Backend Engineer              |
| Candidate: Rohan Kulkarni (PES1UG24CS118 · RR · Sem 4)                           |
| Slot: Jan 9, 3:00 PM [Join Meet] [Re-allot Slot]          [Flag COI / Recuse]    |
+-----------------------------------------+----------------------------------------+
| LEFT PANE: CANDIDATE APPLICATION        | RIGHT PANE: INTERVIEW COCKPIT          |
|                                         |                                        |
| Profile: CSE · Sem 4 · RR Campus        | Timer: [ 14:22 ] [Start/Pause] [Reset] |
| Resume: https://drive.google.com/... ↗  |                                        |
| GitHub: https://github.com/rohan ↗      | Question Set (Seed: 9f3a81c4 · v1)     |
|                                         | [!] Locked on draw   [Regenerate...]   |
| Form Answers:                           | +------------------------------------+ |
| Q1. Why this club?                      | | Q1 [EASY] · tag: sql               | |
| "Built campus bus tracker..."           | | Prompt: Explain B-tree vs Hash idx | |
| Q2. Favorite backend project?           | | [v Reference Answer (Hidden)]      | |
| "..."                                   | | Quick rating: [4/5] Note: [____]   | |
|                                         | +------------------------------------+ |
| Previous Round Scores:                  | | Q2 [MEDIUM] · tag: dsa             | |
| R1 Screening: 8.5 / 10 (PASS)           | | ...                                | |
|                                         | +------------------------------------+ |
|                                         |                                        |
|                                         | FINAL ROUND SCORECARD (Blind until     |
|                                         | submitted)                             |
|                                         | Overall Score (1-10): [ 8 ]            |
|                                         | Verdict:  (●) PASS   ( ) FAIL          |
|                                         | Comments: [ Strong SQL fundamentals ]  |
|                                         |           [ Submit Scorecard ]         |
+-----------------------------------------+----------------------------------------+
```
- **Before first draw:** Right pane shows a single centered action card: **`[ Start Interview & Draw Randomized Question Set ]`** (shows recipe summary `2 Easy · 2 Medium · 1 Hard` — zero bank browsing!).
- **Shortage badge:** If the bank had fewer questions than the recipe requested, displays an amber banner (`Bank shortage: drew 1/2 Hard questions`) without blocking the interview.
- **Blind scoring:** Sibling panelists' scorecards show `Hidden until you submit your evaluation` until this interviewer clicks `Submit Scorecard`.
- **Slot Allotment modal (`[Allot / Re-allot Slot]`):** Picks Date, Start/End time, Mode (`ONLINE` | `OFFLINE`), Venue/Room OR Meeting URL + `[Generate Jitsi Room]` button (with moderator login tip). On overlap, surfaces the exact Postgres GIST conflict message (`Candidate already has an interview at 3:00–3:30 PM` or `You have another slot at this time`).

---

### 3.7 Applicants Pipeline, Leaderboard & Analytics (`/club/[slug]/drives/[driveId]/applicants`)
*Gate: `applicant.view` (scoped to Domain). Bulk decisions require `decision.finalize`; CSV/Copy buttons render & execute only with `applicant.export`.*

```text
+----------------------------------------------------------------------------------+
| Position: [Backend Engineer v]  Round: [All v]  Status: [All v]  [Search SRN]    |
| Bulk Actions (3 selected): [Shortlist] [Waitlist] [Issue Offer] [Reject]         |
| Exports (audited):         [Copy Emails/Phones]   [Export CSV]                   |
+----------------------------------------------------------------------------------+
| [x] | Rank | Candidate (or #A104 if Anon R1) | Sem/Br | Avg Score | Stage | Act  |
|-----|------|---------------------------------|--------|-----------|-------|------|
| [x] | #1   | Rohan Kulkarni (PES1UG24CS118)  | S4 CSE | 8.8 (PASS)| R2    | View |
| [x] | #2   | Sneha Nair     (PES1UG24EC029)  | S4 ECE | 8.5 (PASS)| R2    | View |
| [ ] | #2*  | Kabir Verma    (PES1UG24CS201)  | S2 CSE | 8.5 (PASS)| R2    | View |
+----------------------------------------------------------------------------------+
```
- `*` indicates deterministic tie-breaker tooltip (`Tie broken by Final Round score: 9.0 vs 8.0`; Lead can also drag/set manual tie-break rank).
- Clicking a locked scorecard as Domain Lead/Head shows **`[ Reopen Scorecard (Reason Required) ]`**.
- **Analytics tab:** Pure Tailwind horizontal funnel bars (`Applied 240 -> R1 Shortlisted 92 (38%) -> R2 Passed 24 (10%) -> Offered 12 -> Accepted 11`) plus Branch, Semester, and Campus (`RR` vs `EC`) breakdown tables.

---

### 3.8 Member Directory & Leadership Handoff (`/club/[slug]/members`)
*Gate: `club.directory.view` (read); `club.members.manage` / `club.roles.manage` / `club.ownership.transfer` (write).*
- Filterable table: Name, SRN, Campus, Domain, Role Badges (supports multiple badges per member), Status pill (`ACTIVE` / `INACTIVE` / `ALUMNI` / `REMOVED`), Joined date.
- Co-Head Leadership Panel: Lists current Co-Heads, `[Promote Member to Co-Head]` (password confirm), and `[Transfer Ownership / Step Down]` (blocks stepping down if last Co-Head unless successor selected).

---

### 3.9 Platform Super-Admin Console (`/admin`)
*Gate: `isSuperAdminEffective === true`.*
- **Tab 1 — Clubs:** Table of all PESU clubs (Campus, Status, Member count, Active drives, Co-Heads) + `[+ Create Club]` modal (Name, Slug, Campus, Assign Initial Co-Head by SRN/email) + `[Suspend / Reactivate]` + `[Emergency Head Override]`.
- **Tab 2 — Users:** Search by SRN/email/name -> `[Reset Password]` (generates copyable one-time temporary password, audit-logged), `[Ban / Unban]`, **`[ Impersonate (30m) ]`** (disabled for other Super-Admins or banned users).
- **Tab 3 — Global Audit Log:** Filter by Club, Actor, Impersonated User, Action Category, Date range; displays dual-actor pill (`Admin: Soham -> as Aditi Rao`) and expandable JSON diff viewer.

---

## 4. Critical UI Edge-Case States

| Scenario | UI Behavior |
|---|---|
| **Active Applicant COI Block** | If a Club Member applies to their own club's drive and tries to open that drive's Applicants or Question Bank, UI displays a clear `403 — Access restricted while you have an active application in this drive` lock screen. |
| **Question Bank Access for Interviewer** | Sidebar omits `Question Bank` for pure Interviewers (`rank = 40`); direct URL access returns `403`. |
| **Impersonation Blocked Action** | Password change, DPDP delete account, and Ownership Transfer buttons render disabled with tooltip `Unavailable during Super-Admin impersonation` (and rejected server-side with `403`). |
| **Anonymous Round 1 Screening** | Name, SRN, Email, and Phone render as `Candidate #A104` with a subtle notice: *"External links (GitHub/Resume) may still contain applicant names."* |
| **Zero-Club Student State** | New students see a clean onboarding hero on `/dashboard` with a primary `[ Browse Open PESU Drives ]` CTA instead of empty tables. |
