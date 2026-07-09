-- Internal Management System — run this in the Supabase SQL Editor.
-- Replace nothing; execute as a whole after creating a new project.

-- Safely drop all existing tables to guarantee a clean rebuild with all foreign keys intact
drop table if exists public.tasks cascade;
drop table if exists public.projects cascade;
drop table if exists public.profiles cascade;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  fullname text not null,
  role text not null default 'employee' check (role in ('manager', 'employee'))
);

alter table public.profiles enable row level security;

-- (The automatic trigger has been removed. Profile creation is handled by the Angular frontend via auth.service.ts)

comment on table public.profiles is 'Application users; role manager | employee';

-- Projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

alter table public.projects enable row level security;

-- Tasks
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  status text not null default 'todo' check (status in ('todo', 'in progress', 'done')),
  due_date date,
  project_id uuid references public.projects (id) on delete set null,
  assigned_to uuid not null constraint tasks_assigned_to_fkey references public.profiles (id),
  created_by uuid not null constraint tasks_created_by_fkey references public.profiles (id),
  created_at timestamptz not null default now()
);

create index if not exists tasks_assigned_to_idx on public.tasks (assigned_to);
create index if not exists tasks_project_idx on public.tasks (project_id);

alter table public.tasks enable row level security;

-- Helper function to bypass RLS and check if the current user is a manager without causing infinite recursion
create or replace function public.is_manager()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and role = 'manager'
  );
$$;

-- ─── RLS: profiles ───────────────────────────────────────────────────────
drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "profiles_select_managers_all" on public.profiles;
create policy "profiles_select_managers_all"
  on public.profiles for select
  to authenticated
  using (public.is_manager());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists "profiles_update_managers" on public.profiles;
create policy "profiles_update_managers"
  on public.profiles for update
  to authenticated
  using (public.is_manager());

-- ─── RLS: projects ───────────────────────────────────────────────────────
drop policy if exists "projects_managers_crud" on public.projects;
create policy "projects_managers_crud"
  on public.projects for all
  to authenticated
  using (public.is_manager())
  with check (public.is_manager());

drop policy if exists "projects_select_employee_assigned" on public.projects;
create policy "projects_select_employee_assigned"
  on public.projects for select
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.project_id = projects.id
        and t.assigned_to = auth.uid()
    )
  );

drop policy if exists "projects_select_all_authenticated" on public.projects;
create policy "projects_select_all_authenticated"
  on public.projects for select
  to authenticated
  using (true);

-- ─── RLS: tasks ──────────────────────────────────────────────────────────
drop policy if exists "tasks_select_assignee_or_manager" on public.tasks;
create policy "tasks_select_assignee_or_manager"
  on public.tasks for select
  to authenticated
  using (
    assigned_to = auth.uid()
    or public.is_manager()
  );

drop policy if exists "tasks_insert_managers" on public.tasks;
create policy "tasks_insert_managers"
  on public.tasks for insert
  to authenticated
  with check (
    public.is_manager()
    and created_by = auth.uid()
  );

drop policy if exists "tasks_insert_self" on public.tasks;
create policy "tasks_insert_self"
  on public.tasks for insert
  to authenticated
  with check (
    assigned_to = auth.uid()
    and created_by = auth.uid()
  );

drop policy if exists "tasks_update_managers" on public.tasks;
create policy "tasks_update_managers"
  on public.tasks for update
  to authenticated
  using (public.is_manager());

drop policy if exists "tasks_update_assignee_status_only" on public.tasks;
create policy "tasks_update_assignee_status_only"
  on public.tasks for update
  to authenticated
  using (assigned_to = auth.uid())
  with check (assigned_to = auth.uid());

drop policy if exists "tasks_delete_managers" on public.tasks;
create policy "tasks_delete_managers"
  on public.tasks for delete
  to authenticated
  using (assigned_to = auth.uid() or public.is_manager());

-- Promote first user to manager (run once manually in SQL editor):
-- update public.profiles set role = 'manager' where email = 'your@email.com';


-- ─── MEETINGS MODULE ──────────────────────────────────────────────────────

drop table if exists public.meeting_participants cascade;
drop table if exists public.meetings cascade;
drop table if exists public.system_settings cascade;

-- System Settings (for OAuth Tokens)
create table public.system_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.system_settings enable row level security;

-- Meetings table
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  meeting_date date,
  start_time time,
  end_time time,
  meeting_type text not null default 'Online' check (meeting_type in ('Online', 'In-person')),
  meeting_mode text not null default 'scheduled' check (meeting_mode in ('scheduled', 'instant')),
  status text not null default 'active',
  meeting_link text,
  google_event_id text,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint meetings_schedule_check check (meeting_mode = 'instant' or (meeting_date is not null and start_time is not null and end_time is not null))
);

create index if not exists meetings_created_by_idx on public.meetings (created_by);
create index if not exists meetings_date_idx on public.meetings (meeting_date);

alter table public.meetings enable row level security;

-- Meeting participants join table
create table public.meeting_participants (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  employee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  unique (meeting_id, employee_id)
);

create index if not exists meeting_participants_meeting_idx on public.meeting_participants (meeting_id);
create index if not exists meeting_participants_employee_idx on public.meeting_participants (employee_id);

alter table public.meeting_participants enable row level security;

-- RLS: system_settings (allow managers to view/manage settings)
create policy "system_settings_read_managers"
  on public.system_settings for select
  to authenticated
  using (public.is_manager());

create policy "system_settings_write_managers"
  on public.system_settings for all
  to authenticated
  using (public.is_manager())
  with check (public.is_manager());

-- RLS: meetings
create policy "meetings_select_policy"
  on public.meetings for select
  to authenticated
  using (
    created_by = auth.uid()
    or exists (
      select 1 from public.meeting_participants mp
      where mp.meeting_id = meetings.id
        and mp.employee_id = auth.uid()
    )
    or public.is_manager()
  );

create policy "meetings_insert_policy"
  on public.meetings for insert
  to authenticated
  with check (auth.uid() = created_by);

create policy "meetings_update_policy"
  on public.meetings for update
  to authenticated
  using (
    created_by = auth.uid()
    or public.is_manager()
  );

create policy "meetings_delete_policy"
  on public.meetings for delete
  to authenticated
  using (
    created_by = auth.uid()
    or public.is_manager()
  );

-- RLS: meeting_participants
create policy "participants_select_policy"
  on public.meeting_participants for select
  to authenticated
  using (
    employee_id = auth.uid()
    or public.is_manager()
    or exists (
      select 1 from public.meetings m
      where m.id = meeting_participants.meeting_id
        and m.created_by = auth.uid()
    )
  );

create policy "participants_insert_policy"
  on public.meeting_participants for insert
  to authenticated
  with check (
    public.is_manager()
    or exists (
      select 1 from public.meetings m
      where m.id = meeting_participants.meeting_id
        and m.created_by = auth.uid()
    )
  );

create policy "participants_delete_policy"
  on public.meeting_participants for delete
  to authenticated
  using (
    public.is_manager()
    or exists (
      select 1 from public.meetings m
      where m.id = meeting_participants.meeting_id
        and m.created_by = auth.uid()
    )
  );

-- ─── NOTIFICATIONS MODULE ──────────────────────────────────────────────────────

drop table if exists public.notifications cascade;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  message text not null,
  related_meeting_id uuid references public.meetings(id) on delete cascade,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.notifications enable row level security;

create policy "notifications_select_policy"
  on public.notifications for select
  to authenticated
  using (employee_id = auth.uid());

create policy "notifications_update_policy"
  on public.notifications for update
  to authenticated
  using (employee_id = auth.uid());

create policy "notifications_insert_policy"
  on public.notifications for insert
  to authenticated
  with check (true);

-- Enable Realtime for notifications
begin;
  drop publication if exists supabase_realtime;
  create publication supabase_realtime;
commit;
alter publication supabase_realtime add table public.notifications;

-- ─── CALENDAR NOTES MODULE ────────────────────────────────────────────────────

create table if not exists public.calendar_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  note_date date not null,
  title text not null,
  content text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists calendar_notes_user_date_idx on public.calendar_notes (user_id, note_date);

alter table public.calendar_notes enable row level security;

drop policy if exists "calendar_notes_select_own" on public.calendar_notes;
create policy "calendar_notes_select_own"
  on public.calendar_notes for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "calendar_notes_insert_own" on public.calendar_notes;
create policy "calendar_notes_insert_own"
  on public.calendar_notes for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "calendar_notes_update_own" on public.calendar_notes;
create policy "calendar_notes_update_own"
  on public.calendar_notes for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "calendar_notes_delete_own" on public.calendar_notes;
create policy "calendar_notes_delete_own"
  on public.calendar_notes for delete
  to authenticated
  using (user_id = auth.uid());

grant select, insert, update, delete on public.calendar_notes to authenticated;
grant all on public.calendar_notes to service_role;
