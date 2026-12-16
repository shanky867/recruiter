# Open Questions

**Status: DISCOVERY FROZEN (2026-12-15)** — 0 open questions remaining. All 43 product, architecture, security, and phasing decisions are locked in `docs/DECISIONS.md`.

## Resolved Discovery Log
- [x] **Batch 1 — Big Picture**: PES University scope, campus scale, recruitment-first MVP, Jan 4 deadline, `$0/month` budget, Next.js + Supabase + Drizzle + Tailwind/shadcn stack, zero-spreadsheet success metric (`DEC-001` – `DEC-007`).
- [x] **Batch 2 — PESU Identity, Clubs & `$0` Constraints**: Auth without email cap, Super-Admin club creation, global multi-club accounts + RR/EC/Both campus tags, external resume URLs + compressed club images, in-app notifications + 1-click export, Jan 4 cut (`DEC-008` – `DEC-014`).
- [x] **Batch 3 — RBAC & Super-Admin**: 9-role/11-permission matrix + Co-Heads, flat custom-role schema (UI deferred post-Jan 4), domain + per-round scoping, additive multi-role union, Co-Head ownership transfer invariant, high-signal immutable audit log, guarded Super-Admin impersonation (`DEC-015` – `DEC-020`).
- [x] **Batch 4 — Recruitment (Drives, Forms, Question Bank)**: Multi-role applications (default cap 2), hard eligibility blocks, local+server draft autosave & pre-deadline edits, 8-field per-role form builder + drag-drop + templates, on-demand deterministic seeded question drawing, shortage fallback, live interviewer cockpit, anti-leak RLS + applicant COI block (`DEC-021` – `DEC-028`).
- [x] **Batch 5 — Recruitment (Rounds, Scheduling, Scoring, Offers)**: Per-role pipelines, hybrid Meet/Zoom + Jitsi fallback, interviewer-controlled slot allocation, 1–10 + Pass/Fail scoring, blind scoring + COI + optional anonymous R1, deterministic tie-breakers + audited reopen, bulk decisions/offers -> atomic member conversion, funnel analytics + RBAC-gated CSV/clipboard exports (`DEC-029` – `DEC-036`).
- [x] **Batch 6 — Members, Privacy, Security, UX & Phase 2 Alignment**: Interviewer slot allotment + candidate reschedule request, Jan 4 Member Directory & lifecycle, India DPDP consent/6-mo anonymization/export/deletion, `$0` security hardening + RLS test suite, Desktop-first UI + dark mode + club accent theming + announcements, Phase 2 Events & Record-keeping Finance alignment (`DEC-037` – `DEC-043`).

## Explicitly Parked / Deferred Items (Out of Jan 4 Launch)
- Custom Role Builder UI (Phase 1B — DB schema ready in Phase 1A).
- Candidate Self-Booking Slots (Phase 1B).
- Arbitrary Conditional Form Branching (Phase 1B).
- Google Calendar API OAuth auto-Meet creation (Phase 1B).
- Candidate-facing Timed Online Quizzes (Phase 1B).
- Google OAuth login & Brevo transactional email (Phase 1B).
- Event Management & Member Attendance/Contributions (Phase 2).
- Record-Keeping Finance Management (Phase 2).
