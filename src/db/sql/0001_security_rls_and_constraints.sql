-- Milestone 1 Security, Constraints, Private RLS Helpers, Triggers & Storage Policies
-- Idempotent migration executed after Drizzle schema push (`npm run db:push`).

-- 1. Required extensions & private non-exposed schema
create extension if not exists btree_gist;
create schema if not exists private;
revoke all on schema private from PUBLIC;
grant usage on schema private to authenticated, anon;

-- Explicit schema & table grants for Supabase API / withUserContext()
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.clubs, public.club_domains, public.club_announcements,
  public.recruitment_drives, public.drive_positions, public.forms, public.form_fields
  to anon;

-- 2. UNLOGGED rate limit table for zero-WAL $0 throttling
do $$
begin
  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'rate_limit_buckets' and c.relpersistence = 'p'
  ) then
    alter table public.rate_limit_buckets set unlogged;
  end if;
end $$;

-- 3. GIST double-booking exclusion constraints on interview_slots
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'interview_slots_no_interviewer_overlap'
      and conrelid = 'public.interview_slots'::regclass
  ) then
    alter table public.interview_slots
      add constraint interview_slots_no_interviewer_overlap
      exclude using gist (
        interviewer_user_id with =,
        tstzrange(starts_at, ends_at, '[)') with &&
      )
      where (status = 'SCHEDULED');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'interview_slots_no_applicant_overlap'
      and conrelid = 'public.interview_slots'::regclass
  ) then
    alter table public.interview_slots
      add constraint interview_slots_no_applicant_overlap
      exclude using gist (
        applicant_user_id with =,
        tstzrange(starts_at, ends_at, '[)') with &&
      )
      where (status = 'SCHEDULED');
  end if;
end $$;

-- 4. Append-only audit_logs & private rate_limit_buckets privileges
revoke update, delete on public.audit_logs from authenticated, anon;
revoke all on public.rate_limit_buckets from authenticated, anon;

-- 5. Non-exposed `private` SECURITY DEFINER authorization helpers
-- Direct execution is revoked from PUBLIC, anon, authenticated, and service_role.

create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.is_super_admin = true
      and p.is_banned = false
  );
$$;

revoke execute on function private.is_super_admin() from PUBLIC;
grant execute on function private.is_super_admin() to authenticated, anon;

create or replace function private.has_club_permission(
  p_club_id uuid,
  p_perm text,
  p_domain_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.club_members cm
    join public.member_role_assignments mra on mra.club_member_id = cm.id
    join public.club_role_permissions crp on crp.role_id = mra.club_role_id
    join public.profiles pr on pr.id = cm.user_id
    where cm.club_id = p_club_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'ACTIVE'
      and pr.is_banned = false
      and crp.permission_key = p_perm
      and (
        mra.scope_domain_id is null
        or (p_domain_id is not null and mra.scope_domain_id = p_domain_id)
      )
  );
$$;

revoke execute on function private.has_club_permission(uuid, text, uuid) from PUBLIC;
grant execute on function private.has_club_permission(uuid, text, uuid) to authenticated, anon;

create or replace function private.is_active_drive_applicant(p_drive_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.applications a
    where a.drive_id = p_drive_id
      and a.applicant_user_id = (select auth.uid())
      and a.status <> 'WITHDRAWN'
  );
$$;

revoke execute on function private.is_active_drive_applicant(uuid) from PUBLIC;
grant execute on function private.is_active_drive_applicant(uuid) to authenticated, anon;

create or replace function private.is_assigned_evaluator(
  p_application_id uuid,
  p_round_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.applications a
    join public.drive_rounds dr on dr.id = p_round_id and dr.drive_id = a.drive_id
    join public.round_evaluators re on re.round_id = dr.id and re.user_id = (select auth.uid())
    where a.id = p_application_id
      and not private.is_active_drive_applicant(a.drive_id)
      and not exists (
        select 1 from public.evaluator_coi_flags coi
        where coi.application_id = a.id
          and coi.evaluator_user_id = (select auth.uid())
      )
  );
$$;

revoke execute on function private.is_assigned_evaluator(uuid, uuid) from PUBLIC;
grant execute on function private.is_assigned_evaluator(uuid, uuid) to authenticated, anon;

create or replace function private.has_submitted_evaluation(
  p_application_id uuid,
  p_round_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.evaluations e
    where e.application_id = p_application_id
      and e.round_id = p_round_id
      and e.evaluator_user_id = (select auth.uid())
      and e.submitted_at is not null
  );
$$;

revoke execute on function private.has_submitted_evaluation(uuid, uuid) from PUBLIC;
grant execute on function private.has_submitted_evaluation(uuid, uuid) to authenticated, anon;

-- 6. Last Co-Head Invariant Trigger & Atomic Ownership Transfer (`DEC-019`)
create or replace function private.enforce_last_cohead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club_id uuid;
  v_is_cohead boolean;
  v_remaining integer;
begin
  if current_setting('app.bypass_cohead_guard', true) = 'on' then
    return coalesce(new, old);
  end if;

  if tg_table_name = 'member_role_assignments' then
    select cr.club_id, (cr.rank = 100)
      into v_club_id, v_is_cohead
    from public.club_roles cr
    where cr.id = old.club_role_id;

    if not coalesce(v_is_cohead, false) then
      return coalesce(new, old);
    end if;

    select count(distinct cm.user_id) into v_remaining
    from public.club_members cm
    join public.member_role_assignments mra on mra.club_member_id = cm.id
    join public.club_roles cr on cr.id = mra.club_role_id
    where cm.club_id = v_club_id
      and cm.status = 'ACTIVE'
      and cr.rank = 100
      and mra.id <> old.id;

    if v_remaining < 1 then
      raise exception 'Club must retain at least one active Co-Head; transfer ownership first'
        using errcode = 'check_violation';
    end if;
  elsif tg_table_name = 'club_members' then
    if tg_op = 'UPDATE' and new.status = 'ACTIVE' then
      return new;
    end if;

    select exists (
      select 1 from public.member_role_assignments mra
      join public.club_roles cr on cr.id = mra.club_role_id
      where mra.club_member_id = old.id and cr.rank = 100
    ) into v_is_cohead;

    if not coalesce(v_is_cohead, false) then
      return coalesce(new, old);
    end if;

    select count(distinct cm.user_id) into v_remaining
    from public.club_members cm
    join public.member_role_assignments mra on mra.club_member_id = cm.id
    join public.club_roles cr on cr.id = mra.club_role_id
    where cm.club_id = old.club_id
      and cm.status = 'ACTIVE'
      and cr.rank = 100
      and cm.id <> old.id;

    if v_remaining < 1 then
      raise exception 'Club must retain at least one active Co-Head; transfer ownership first'
        using errcode = 'check_violation';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_enforce_last_cohead_assignment on public.member_role_assignments;
create trigger trg_enforce_last_cohead_assignment
  before delete or update on public.member_role_assignments
  for each row execute function private.enforce_last_cohead();

drop trigger if exists trg_enforce_last_cohead_member on public.club_members;
create trigger trg_enforce_last_cohead_member
  before delete or update of status on public.club_members
  for each row execute function private.enforce_last_cohead();

-- 7. Enable Row-Level Security on ALL 23 Phase 1A tables
alter table public.profiles enable row level security;
alter table public.clubs enable row level security;
alter table public.club_domains enable row level security;
alter table public.club_announcements enable row level security;
alter table public.notifications enable row level security;
alter table public.club_roles enable row level security;
alter table public.club_role_permissions enable row level security;
alter table public.club_members enable row level security;
alter table public.member_role_assignments enable row level security;
alter table public.forms enable row level security;
alter table public.form_fields enable row level security;
alter table public.recruitment_drives enable row level security;
alter table public.drive_positions enable row level security;
alter table public.drive_rounds enable row level security;
alter table public.round_evaluators enable row level security;
alter table public.applications enable row level security;
alter table public.question_bank_items enable row level security;
alter table public.drawn_question_sets enable row level security;
alter table public.interview_slots enable row level security;
alter table public.evaluations enable row level security;
alter table public.evaluator_coi_flags enable row level security;
alter table public.audit_logs enable row level security;
alter table public.rate_limit_buckets enable row level security;

-- 8. Row-Level Security Policies (clean re-runnable drop + create)

-- profiles
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or private.is_super_admin()
    or exists (
      select 1 from public.club_members cm1
      join public.club_members cm2 on cm1.club_id = cm2.club_id
      where cm1.user_id = (select auth.uid())
        and cm1.status = 'ACTIVE'
        and cm2.user_id = public.profiles.id
    )
    or exists (
      select 1 from public.applications a
      join public.drive_positions dp on dp.id = a.position_id
      where a.applicant_user_id = public.profiles.id
        and not private.is_active_drive_applicant(a.drive_id)
        and (
          private.has_club_permission(a.club_id, 'applicant.view', dp.domain_id)
          or private.is_assigned_evaluator(a.id, a.current_round_id)
        )
    )
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- clubs (public active clubs readable by anon + authenticated)
drop policy if exists clubs_select_public on public.clubs;
create policy clubs_select_public on public.clubs
  for select to anon, authenticated
  using (status = 'ACTIVE' or private.is_super_admin() or private.has_club_permission(id, 'club.directory.view'));

drop policy if exists clubs_update_settings on public.clubs;
create policy clubs_update_settings on public.clubs
  for update to authenticated
  using (private.has_club_permission(id, 'club.settings.edit') or private.is_super_admin())
  with check (private.has_club_permission(id, 'club.settings.edit') or private.is_super_admin());

-- club_domains
drop policy if exists club_domains_select_public on public.club_domains;
create policy club_domains_select_public on public.club_domains
  for select to anon, authenticated
  using (
    exists (select 1 from public.clubs c where c.id = public.club_domains.club_id and c.status = 'ACTIVE')
    or private.has_club_permission(public.club_domains.club_id, 'club.directory.view')
  );

drop policy if exists club_domains_manage on public.club_domains;
create policy club_domains_manage on public.club_domains
  for all to authenticated
  using (private.has_club_permission(club_id, 'club.settings.edit'))
  with check (private.has_club_permission(club_id, 'club.settings.edit'));

-- club_announcements
drop policy if exists club_announcements_select on public.club_announcements;
create policy club_announcements_select on public.club_announcements
  for select to anon, authenticated
  using (
    visibility = 'PUBLIC'
    or private.has_club_permission(club_id, 'club.directory.view')
  );

drop policy if exists club_announcements_manage on public.club_announcements;
create policy club_announcements_manage on public.club_announcements
  for all to authenticated
  using (private.has_club_permission(club_id, 'club.announcements.manage', domain_id))
  with check (private.has_club_permission(club_id, 'club.announcements.manage', domain_id));

-- notifications
drop policy if exists notifications_own on public.notifications;
create policy notifications_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- club_roles & club_role_permissions
drop policy if exists club_roles_select on public.club_roles;
create policy club_roles_select on public.club_roles
  for select to authenticated
  using (private.has_club_permission(club_id, 'club.directory.view') or private.is_super_admin());

drop policy if exists club_role_permissions_select on public.club_role_permissions;
create policy club_role_permissions_select on public.club_role_permissions
  for select to authenticated
  using (
    exists (
      select 1 from public.club_roles cr
      where cr.id = public.club_role_permissions.role_id
        and (private.has_club_permission(cr.club_id, 'club.directory.view') or private.is_super_admin())
    )
  );

-- club_members & member_role_assignments
drop policy if exists club_members_select on public.club_members;
create policy club_members_select on public.club_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_club_permission(club_id, 'club.directory.view')
    or private.is_super_admin()
  );

drop policy if exists club_members_manage on public.club_members;
create policy club_members_manage on public.club_members
  for all to authenticated
  using (private.has_club_permission(club_id, 'club.members.manage'))
  with check (private.has_club_permission(club_id, 'club.members.manage'));

drop policy if exists member_role_assignments_select on public.member_role_assignments;
create policy member_role_assignments_select on public.member_role_assignments
  for select to authenticated
  using (
    exists (
      select 1 from public.club_members cm
      where cm.id = public.member_role_assignments.club_member_id
        and (cm.user_id = (select auth.uid()) or private.has_club_permission(cm.club_id, 'club.directory.view'))
    )
  );

-- recruitment_drives, drive_positions, drive_rounds, forms, form_fields
drop policy if exists recruitment_drives_select on public.recruitment_drives;
create policy recruitment_drives_select on public.recruitment_drives
  for select to anon, authenticated
  using (
    status in ('OPEN', 'CLOSED')
    or private.has_club_permission(club_id, 'drive.manage')
    or private.has_club_permission(club_id, 'applicant.view')
  );

drop policy if exists recruitment_drives_manage on public.recruitment_drives;
create policy recruitment_drives_manage on public.recruitment_drives
  for all to authenticated
  using (private.has_club_permission(club_id, 'drive.manage') and not private.is_active_drive_applicant(id))
  with check (private.has_club_permission(club_id, 'drive.manage') and not private.is_active_drive_applicant(id));

drop policy if exists drive_positions_select on public.drive_positions;
create policy drive_positions_select on public.drive_positions
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.recruitment_drives rd
      where rd.id = public.drive_positions.drive_id
        and (
          rd.status in ('OPEN', 'CLOSED')
          or private.has_club_permission(public.drive_positions.club_id, 'drive.manage', public.drive_positions.domain_id)
        )
    )
  );

drop policy if exists drive_positions_manage on public.drive_positions;
create policy drive_positions_manage on public.drive_positions
  for all to authenticated
  using (private.has_club_permission(club_id, 'drive.manage', domain_id) and not private.is_active_drive_applicant(drive_id))
  with check (private.has_club_permission(club_id, 'drive.manage', domain_id) and not private.is_active_drive_applicant(drive_id));

drop policy if exists drive_rounds_select on public.drive_rounds;
create policy drive_rounds_select on public.drive_rounds
  for select to authenticated
  using (
    exists (
      select 1 from public.applications a
      where a.position_id = public.drive_rounds.position_id and a.applicant_user_id = (select auth.uid())
    )
    or private.has_club_permission(public.drive_rounds.club_id, 'drive.manage')
    or exists (
      select 1 from public.round_evaluators re
      where re.round_id = public.drive_rounds.id and re.user_id = (select auth.uid())
    )
  );

drop policy if exists round_evaluators_select on public.round_evaluators;
create policy round_evaluators_select on public.round_evaluators
  for select to authenticated
  using (user_id = (select auth.uid()) or private.has_club_permission(club_id, 'drive.manage'));

drop policy if exists forms_select on public.forms;
create policy forms_select on public.forms
  for select to anon, authenticated
  using (true);

drop policy if exists form_fields_select on public.form_fields;
create policy form_fields_select on public.form_fields
  for select to anon, authenticated
  using (true);

-- applications (own OR club reviewer without active-applicant COI)
drop policy if exists applications_select on public.applications;
create policy applications_select on public.applications
  for select to authenticated
  using (
    applicant_user_id = (select auth.uid())
    or (
      not private.is_active_drive_applicant(drive_id)
      and (
        exists (
          select 1 from public.drive_positions dp
          where dp.id = public.applications.position_id
            and private.has_club_permission(public.applications.club_id, 'applicant.view', dp.domain_id)
        )
        or private.is_assigned_evaluator(public.applications.id, public.applications.current_round_id)
      )
    )
  );

drop policy if exists applications_insert_own on public.applications;
create policy applications_insert_own on public.applications
  for insert to authenticated
  with check (applicant_user_id = (select auth.uid()));

drop policy if exists applications_update_own on public.applications;
create policy applications_update_own on public.applications
  for update to authenticated
  using (applicant_user_id = (select auth.uid()))
  with check (applicant_user_id = (select auth.uid()));

-- question_bank_items: ZERO direct select for Interviewers or active drive applicants (`DEC-028`)
drop policy if exists question_bank_manage_only on public.question_bank_items;
create policy question_bank_manage_only on public.question_bank_items
  for all to authenticated
  using (
    private.has_club_permission(club_id, 'question_bank.manage', domain_id)
    and not exists (
      select 1 from public.applications a
      join public.recruitment_drives rd on rd.id = a.drive_id
      where a.club_id = public.question_bank_items.club_id
        and a.applicant_user_id = (select auth.uid())
        and a.status <> 'WITHDRAWN'
        and rd.status in ('OPEN', 'CLOSED')
    )
  )
  with check (private.has_club_permission(club_id, 'question_bank.manage', domain_id));

-- drawn_question_sets: assigned evaluators & leads (never applicants!)
drop policy if exists drawn_question_sets_select on public.drawn_question_sets;
create policy drawn_question_sets_select on public.drawn_question_sets
  for select to authenticated
  using (
    private.is_assigned_evaluator(application_id, round_id)
    or (
      private.has_club_permission(public.drawn_question_sets.club_id, 'question_bank.manage')
      and not exists (
        select 1 from public.applications a
        where a.id = public.drawn_question_sets.application_id and private.is_active_drive_applicant(a.drive_id)
      )
    )
  );

-- interview_slots
drop policy if exists interview_slots_select on public.interview_slots;
create policy interview_slots_select on public.interview_slots
  for select to authenticated
  using (
    applicant_user_id = (select auth.uid())
    or interviewer_user_id = (select auth.uid())
    or private.has_club_permission(club_id, 'interview.schedule.all')
  );

-- evaluations (blind scoring enforced!)
drop policy if exists evaluations_select on public.evaluations;
create policy evaluations_select on public.evaluations
  for select to authenticated
  using (
    evaluator_user_id = (select auth.uid())
    or (
      private.is_assigned_evaluator(application_id, round_id)
      and private.has_submitted_evaluation(application_id, round_id)
    )
    or (
      exists (
        select 1 from public.applications a
        join public.drive_positions dp on dp.id = a.position_id
        where a.id = public.evaluations.application_id
          and not private.is_active_drive_applicant(a.drive_id)
          and private.has_club_permission(public.evaluations.club_id, 'decision.finalize', dp.domain_id)
      )
    )
  );

drop policy if exists evaluations_upsert_own on public.evaluations;
create policy evaluations_upsert_own on public.evaluations
  for insert to authenticated
  with check (
    evaluator_user_id = (select auth.uid())
    and private.is_assigned_evaluator(application_id, round_id)
  );

drop policy if exists evaluations_update_own on public.evaluations;
create policy evaluations_update_own on public.evaluations
  for update to authenticated
  using (
    evaluator_user_id = (select auth.uid())
    and submitted_at is null
  )
  with check (evaluator_user_id = (select auth.uid()));

-- evaluator_coi_flags
drop policy if exists coi_flags_select on public.evaluator_coi_flags;
create policy coi_flags_select on public.evaluator_coi_flags
  for select to authenticated
  using (
    evaluator_user_id = (select auth.uid())
    or private.has_club_permission(club_id, 'drive.manage')
  );

drop policy if exists coi_flags_insert_own on public.evaluator_coi_flags;
create policy coi_flags_insert_own on public.evaluator_coi_flags
  for insert to authenticated
  with check (evaluator_user_id = (select auth.uid()));

-- audit_logs
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    private.is_super_admin()
    or (club_id is not null and private.has_club_permission(club_id, 'audit.view'))
  );

-- 9. Supabase Storage bucket `club-assets` + policies (INSERT + SELECT + UPDATE + DELETE)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'club-assets',
  'club-assets',
  true,
  838860,
  array['image/webp', 'image/png', 'image/jpeg']
)
on conflict (id) do nothing;

drop policy if exists club_assets_public_read on storage.objects;
create policy club_assets_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'club-assets');

drop policy if exists club_assets_club_insert on storage.objects;
create policy club_assets_club_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'club-assets'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and private.has_club_permission(((storage.foldername(name))[1])::uuid, 'club.settings.edit')
  );

drop policy if exists club_assets_club_update on storage.objects;
create policy club_assets_club_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'club-assets'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and private.has_club_permission(((storage.foldername(name))[1])::uuid, 'club.settings.edit')
  )
  with check (
    bucket_id = 'club-assets'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and private.has_club_permission(((storage.foldername(name))[1])::uuid, 'club.settings.edit')
  );

drop policy if exists club_assets_club_delete on storage.objects;
create policy club_assets_club_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'club-assets'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and private.has_club_permission(((storage.foldername(name))[1])::uuid, 'club.settings.edit')
  );
