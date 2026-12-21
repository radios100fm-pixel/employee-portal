-- לוח שיבוצים (replacement board): who actually broadcasts each show on a given date.
-- The standing weekly schedule (public.shows) is the default. A row here means that on that date
-- someone else covers the show (the DJ is sick, on a day off, ...). Used by 89.1FM.

create table public.shift_replacements (
  id uuid primary key default gen_random_uuid(),
  station_id text not null references public.stations (id),
  show_id uuid not null references public.shows (id) on delete cascade,
  on_date date not null,
  -- Snapshot of the show when the replacement was set, so the notice stays readable if the show changes.
  start_min int not null,
  duration_min int not null,
  show_name text not null,
  original_host text not null default '',
  -- The person who covers: an employee (gets notified) or a free-text name (someone without a user).
  replacement_id uuid references public.profiles (id) on delete set null,
  replacement_name text not null,
  note text,
  seen_at timestamptz,        -- the replacement pressed "קיבלתי"
  reminded_at timestamptz,    -- day-before reminder email sent
  created_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (show_id, on_date)
);

create index on public.shift_replacements (station_id, on_date);
create index on public.shift_replacements (replacement_id, on_date);

-- Who manages a station's board: admins, the station's approver (89.1FM: Vlad), and its schedule editors.
create or replace function public.can_manage_shifts(st text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.active and (p.is_admin or st = any (p.schedule_editor_stations)
      or exists (select 1 from stations s where s.id = st and s.approver_id = p.id))
    from profiles p where p.id = auth.uid()), false)
$$;

-- Who sees it: the station's employees and its managers.
create or replace function public.can_view_shifts(st text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_manage_shifts(st) or coalesce(public.my_station() = st, false)
$$;

alter table public.shift_replacements enable row level security;
create policy "shift board readable by station" on public.shift_replacements
  for select to authenticated using (public.can_view_shifts(station_id) or replacement_id = auth.uid());
create policy "shift board editable by station managers" on public.shift_replacements
  for all to authenticated using (public.can_manage_shifts(station_id)) with check (public.can_manage_shifts(station_id));
-- The replacement's "קיבלתי" is saved by the server after checking it is them.
