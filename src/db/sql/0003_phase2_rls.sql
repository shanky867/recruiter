-- Phase 2 Migration: Event Management & Record-Keeping Finance Ledger

create table if not exists public.events (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  title text not null,
  slug text not null,
  event_type text not null default 'WORKSHOP',
  visibility text not null default 'PUBLIC',
  status text not null default 'DRAFT',
  mode text not null default 'OFFLINE',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  venue text,
  meeting_url text,
  capacity integer,
  budget_allocated_paise integer not null default 0,
  description text,
  post_event_summary text,
  checkin_secret text not null,
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_type_chk check (event_type in ('WORKSHOP', 'HACKATHON', 'SEMINAR', 'COMPETITION', 'MEETUP', 'OTHER')),
  constraint events_visibility_chk check (visibility in ('PUBLIC', 'INTERNAL')),
  constraint events_status_chk check (status in ('DRAFT', 'PENDING_APPROVAL', 'PUBLISHED', 'COMPLETED', 'CANCELLED')),
  constraint events_mode_chk check (mode in ('ONLINE', 'OFFLINE', 'HYBRID')),
  constraint events_time_chk check (ends_at > starts_at),
  constraint events_budget_chk check (budget_allocated_paise >= 0)
);

create unique index if not exists events_club_slug_unique_idx on public.events (club_id, slug);
create index if not exists events_club_starts_idx on public.events (club_id, starts_at);

create table if not exists public.event_registrations (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  status text not null default 'REGISTERED',
  answers_json jsonb not null default '{}'::jsonb,
  checkin_token text not null,
  checked_in_at timestamptz,
  checked_in_by uuid references public.profiles(id),
  certificate_issued_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_registrations_status_chk check (status in ('REGISTERED', 'WAITLISTED', 'CANCELLED', 'ATTENDED'))
);

create unique index if not exists event_registrations_event_user_unique_idx on public.event_registrations (event_id, user_id);
create index if not exists event_registrations_user_idx on public.event_registrations (user_id, status);

create table if not exists public.event_tasks (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  assignee_user_id uuid references public.profiles(id),
  due_at timestamptz,
  is_completed boolean not null default false,
  completed_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists event_tasks_event_idx on public.event_tasks (event_id, is_completed);

create table if not exists public.member_contributions (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  event_id uuid references public.events(id) on delete set null,
  kind text not null,
  points smallint not null default 5,
  note text not null,
  recorded_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint member_contributions_kind_chk check (kind in ('EVENT_ATTENDANCE', 'TASK_COMPLETED', 'CONTRIBUTION_LOG')),
  constraint member_contributions_points_chk check (points >= 0)
);

create index if not exists member_contributions_club_user_idx on public.member_contributions (club_id, user_id);

create table if not exists public.club_finance_settings (
  club_id uuid primary key references public.clubs(id) on delete cascade,
  approval_threshold_paise integer not null default 500000,
  opening_balance_paise integer not null default 0,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  constraint club_finance_threshold_chk check (approval_threshold_paise >= 0)
);

create table if not exists public.finance_ledger_entries (
  id uuid primary key,
  club_id uuid not null references public.clubs(id) on delete cascade,
  event_id uuid references public.events(id) on delete set null,
  entry_type text not null,
  category text not null,
  amount_paise integer not null,
  description text not null,
  receipt_url text,
  entry_date timestamptz not null,
  status text not null default 'PENDING_APPROVAL',
  requested_by uuid not null references public.profiles(id),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  rejection_reason text,
  reimbursed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_ledger_type_chk check (entry_type in ('INCOME', 'EXPENSE', 'REIMBURSEMENT')),
  constraint finance_ledger_amount_chk check (amount_paise > 0),
  constraint finance_ledger_status_chk check (status in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REIMBURSED'))
);

create index if not exists finance_ledger_club_date_idx on public.finance_ledger_entries (club_id, entry_date);
create index if not exists finance_ledger_event_idx on public.finance_ledger_entries (event_id);

grant select on public.events to anon;
grant select, insert, update, delete on
  public.events,
  public.event_registrations,
  public.event_tasks,
  public.member_contributions,
  public.club_finance_settings,
  public.finance_ledger_entries
  to authenticated;

alter table public.events enable row level security;
alter table public.event_registrations enable row level security;
alter table public.event_tasks enable row level security;
alter table public.member_contributions enable row level security;
alter table public.club_finance_settings enable row level security;
alter table public.finance_ledger_entries enable row level security;

-- events RLS
create policy events_public_anon_select on public.events
  for select to anon
  using (visibility = 'PUBLIC' and status in ('PUBLISHED', 'COMPLETED'));

create policy events_authenticated_select on public.events
  for select to authenticated
  using (
    (public.events.visibility = 'PUBLIC' and public.events.status in ('PUBLISHED', 'COMPLETED'))
    or exists (
      select 1 from public.club_members cm
      where cm.club_id = public.events.club_id
        and cm.user_id = (select auth.uid())
        and cm.status = 'ACTIVE'
    )
    or private.is_super_admin()
  );

create policy events_manage_write on public.events
  for all to authenticated
  using (
    private.has_club_permission(public.events.club_id, 'event.manage', null)
    or private.has_club_permission(public.events.club_id, 'club.settings.edit', null)
  )
  with check (
    private.has_club_permission(public.events.club_id, 'event.manage', null)
    or private.has_club_permission(public.events.club_id, 'club.settings.edit', null)
  );

-- event_registrations RLS
create policy event_registrations_select on public.event_registrations
  for select to authenticated
  using (
    public.event_registrations.user_id = (select auth.uid())
    or private.has_club_permission(public.event_registrations.club_id, 'event.manage', null)
    or private.is_super_admin()
  );

create policy event_registrations_insert_own on public.event_registrations
  for insert to authenticated
  with check (public.event_registrations.user_id = (select auth.uid()));

create policy event_registrations_manage_update on public.event_registrations
  for update to authenticated
  using (
    public.event_registrations.user_id = (select auth.uid())
    or private.has_club_permission(public.event_registrations.club_id, 'event.manage', null)
  )
  with check (
    public.event_registrations.user_id = (select auth.uid())
    or private.has_club_permission(public.event_registrations.club_id, 'event.manage', null)
  );

-- event_tasks RLS
create policy event_tasks_select on public.event_tasks
  for select to authenticated
  using (
    public.event_tasks.assignee_user_id = (select auth.uid())
    or private.has_club_permission(public.event_tasks.club_id, 'event.manage', null)
  );

create policy event_tasks_write on public.event_tasks
  for all to authenticated
  using (private.has_club_permission(public.event_tasks.club_id, 'event.manage', null))
  with check (private.has_club_permission(public.event_tasks.club_id, 'event.manage', null));

-- member_contributions RLS
create policy member_contributions_select on public.member_contributions
  for select to authenticated
  using (
    exists (
      select 1 from public.club_members cm
      where cm.club_id = public.member_contributions.club_id
        and cm.user_id = (select auth.uid())
        and cm.status = 'ACTIVE'
    )
    or private.is_super_admin()
  );

create policy member_contributions_write on public.member_contributions
  for all to authenticated
  using (
    private.has_club_permission(public.member_contributions.club_id, 'event.manage', null)
    or private.has_club_permission(public.member_contributions.club_id, 'club.members.manage', null)
  )
  with check (
    private.has_club_permission(public.member_contributions.club_id, 'event.manage', null)
    or private.has_club_permission(public.member_contributions.club_id, 'club.members.manage', null)
  );

-- club_finance_settings & finance_ledger_entries RLS
create policy club_finance_settings_select on public.club_finance_settings
  for select to authenticated
  using (
    private.has_club_permission(public.club_finance_settings.club_id, 'finance.view', null)
    or private.has_club_permission(public.club_finance_settings.club_id, 'finance.manage', null)
    or private.has_club_permission(public.club_finance_settings.club_id, 'finance.approve', null)
    or private.is_super_admin()
  );

create policy club_finance_settings_write on public.club_finance_settings
  for all to authenticated
  using (private.has_club_permission(public.club_finance_settings.club_id, 'finance.approve', null))
  with check (private.has_club_permission(public.club_finance_settings.club_id, 'finance.approve', null));

create policy finance_ledger_select on public.finance_ledger_entries
  for select to authenticated
  using (
    private.has_club_permission(public.finance_ledger_entries.club_id, 'finance.view', null)
    or private.has_club_permission(public.finance_ledger_entries.club_id, 'finance.manage', null)
    or private.has_club_permission(public.finance_ledger_entries.club_id, 'finance.approve', null)
    or private.is_super_admin()
  );

create policy finance_ledger_insert on public.finance_ledger_entries
  for insert to authenticated
  with check (
    private.has_club_permission(public.finance_ledger_entries.club_id, 'finance.manage', null)
    or private.has_club_permission(public.finance_ledger_entries.club_id, 'finance.approve', null)
  );

create policy finance_ledger_update on public.finance_ledger_entries
  for update to authenticated
  using (private.has_club_permission(public.finance_ledger_entries.club_id, 'finance.approve', null))
  with check (private.has_club_permission(public.finance_ledger_entries.club_id, 'finance.approve', null));
