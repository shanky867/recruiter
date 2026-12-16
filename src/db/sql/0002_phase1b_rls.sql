-- Phase 1B Migration: Candidate Self-Booking Slots & Timed Online Quizzes

alter table public.drive_rounds
  add column if not exists quiz_duration_minutes smallint;

create table if not exists public.round_slot_offers (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  round_id uuid not null references public.drive_rounds(id) on delete cascade,
  interviewer_user_id uuid not null references public.profiles(id),
  mode text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  venue_room text,
  meeting_url text,
  is_jitsi boolean not null default false,
  status text not null default 'OPEN',
  booked_application_id uuid references public.applications(id) on delete set null,
  booked_interview_slot_id uuid references public.interview_slots(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint round_slot_offers_mode_chk check (mode in ('ONLINE', 'OFFLINE')),
  constraint round_slot_offers_status_chk check (status in ('OPEN', 'BOOKED', 'CANCELLED')),
  constraint round_slot_offers_time_chk check (ends_at > starts_at)
);

create index if not exists round_slot_offers_round_status_idx
  on public.round_slot_offers (round_id, status, starts_at);

create table if not exists public.quiz_questions (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  round_id uuid not null references public.drive_rounds(id) on delete cascade,
  prompt text not null,
  options_json jsonb not null,
  correct_option_index smallint not null,
  points smallint not null default 1,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  constraint quiz_questions_points_chk check (points >= 1),
  constraint quiz_questions_correct_idx_chk check (correct_option_index >= 0)
);

create index if not exists quiz_questions_round_order_idx
  on public.quiz_questions (round_id, sort_order);

create table if not exists public.quiz_attempts (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  round_id uuid not null references public.drive_rounds(id) on delete cascade,
  applicant_user_id uuid not null references public.profiles(id),
  duration_minutes smallint not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz,
  question_order_json jsonb not null default '[]'::jsonb,
  option_shuffle_json jsonb not null default '{}'::jsonb,
  answers_json jsonb not null default '{}'::jsonb,
  auto_score smallint,
  max_score smallint,
  status text not null default 'IN_PROGRESS',
  created_at timestamptz not null default now(),
  constraint quiz_attempts_status_chk check (status in ('IN_PROGRESS', 'SUBMITTED', 'EXPIRED'))
);

create unique index if not exists quiz_attempts_app_round_unique_idx
  on public.quiz_attempts (application_id, round_id);

create index if not exists quiz_attempts_applicant_idx
  on public.quiz_attempts (applicant_user_id, status);

grant select, insert, update, delete on
  public.round_slot_offers,
  public.quiz_questions,
  public.quiz_attempts
  to authenticated;

alter table public.round_slot_offers enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;

-- round_slot_offers RLS
create policy round_slot_offers_select on public.round_slot_offers
  for select to authenticated
  using (
    (
      exists (
        select 1
        from public.applications a
        where a.applicant_user_id = (select auth.uid())
          and a.current_round_id = public.round_slot_offers.round_id
          and a.status in ('SUBMITTED', 'SHORTLISTED', 'WAITLISTED')
          and (
            public.round_slot_offers.status = 'OPEN'
            or public.round_slot_offers.booked_application_id = a.id
          )
      )
    )
    or (
      exists (
        select 1
        from public.drive_rounds dr
        join public.drive_positions dp on dp.id = dr.position_id
        where dr.id = public.round_slot_offers.round_id
          and not private.is_active_drive_applicant(dr.drive_id)
          and (
            private.has_club_permission(public.round_slot_offers.club_id, 'interview.schedule.all', dp.domain_id)
            or private.has_club_permission(public.round_slot_offers.club_id, 'decision.finalize', dp.domain_id)
            or (
              private.has_club_permission(public.round_slot_offers.club_id, 'interview.schedule.assigned', dp.domain_id)
              and public.round_slot_offers.interviewer_user_id = (select auth.uid())
            )
          )
      )
    )
  );

create policy round_slot_offers_write on public.round_slot_offers
  for all to authenticated
  using (
    exists (
      select 1
      from public.drive_rounds dr
      join public.drive_positions dp on dp.id = dr.position_id
      where dr.id = public.round_slot_offers.round_id
        and not private.is_active_drive_applicant(dr.drive_id)
        and (
          private.has_club_permission(public.round_slot_offers.club_id, 'interview.schedule.all', dp.domain_id)
          or (
            private.has_club_permission(public.round_slot_offers.club_id, 'interview.schedule.assigned', dp.domain_id)
            and public.round_slot_offers.interviewer_user_id = (select auth.uid())
          )
        )
    )
  )
  with check (
    exists (
      select 1
      from public.drive_rounds dr
      join public.drive_positions dp on dp.id = dr.position_id
      where dr.id = public.round_slot_offers.round_id
        and not private.is_active_drive_applicant(dr.drive_id)
        and (
          private.has_club_permission(public.round_slot_offers.club_id, 'interview.schedule.all', dp.domain_id)
          or (
            private.has_club_permission(public.round_slot_offers.club_id, 'interview.schedule.assigned', dp.domain_id)
            and public.round_slot_offers.interviewer_user_id = (select auth.uid())
          )
        )
    )
  );

-- quiz_questions RLS (never directly readable by applicants or pure interviewers)
create policy quiz_questions_manage on public.quiz_questions
  for all to authenticated
  using (
    exists (
      select 1
      from public.drive_rounds dr
      join public.drive_positions dp on dp.id = dr.position_id
      where dr.id = public.quiz_questions.round_id
        and not private.is_active_drive_applicant(dr.drive_id)
        and private.has_club_permission(public.quiz_questions.club_id, 'drive.manage', dp.domain_id)
    )
  )
  with check (
    exists (
      select 1
      from public.drive_rounds dr
      join public.drive_positions dp on dp.id = dr.position_id
      where dr.id = public.quiz_questions.round_id
        and not private.is_active_drive_applicant(dr.drive_id)
        and private.has_club_permission(public.quiz_questions.club_id, 'drive.manage', dp.domain_id)
    )
  );

-- quiz_attempts RLS
create policy quiz_attempts_select on public.quiz_attempts
  for select to authenticated
  using (
    public.quiz_attempts.applicant_user_id = (select auth.uid())
    or exists (
      select 1
      from public.drive_rounds dr
      join public.drive_positions dp on dp.id = dr.position_id
      where dr.id = public.quiz_attempts.round_id
        and not private.is_active_drive_applicant(dr.drive_id)
        and (
          private.has_club_permission(public.quiz_attempts.club_id, 'applicant.view', dp.domain_id)
          or private.has_club_permission(public.quiz_attempts.club_id, 'decision.finalize', dp.domain_id)
        )
    )
  );

create policy quiz_attempts_applicant_write on public.quiz_attempts
  for insert to authenticated
  with check (public.quiz_attempts.applicant_user_id = (select auth.uid()));

create policy quiz_attempts_applicant_update on public.quiz_attempts
  for update to authenticated
  using (public.quiz_attempts.applicant_user_id = (select auth.uid()))
  with check (public.quiz_attempts.applicant_user_id = (select auth.uid()));
