-- Base portal: stations, employees (profiles), announcements.
-- Run in the Supabase SQL editor, or with `supabase db push`.

create table public.stations (
  id text primary key,                 -- '100fm' | '91fm' | '891fm'
  name text not null,                  -- display name
  finance_group text not null,         -- '100' | '91_891' : which finance team gets documents
  sort int not null default 0
);

insert into public.stations (id, name, finance_group, sort) values
  ('100fm', 'רדיוס 100FM', '100', 1),
  ('91fm',  '91FM',        '91_891', 2),
  ('891fm', '89.1FM',      '91_891', 3);

-- One row per employee. id = the Supabase auth user id.
-- Rows are created by an admin (server side, service role); employees can't sign themselves up.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null,
  phone text,
  station_id text not null references public.stations (id),
  manager_id uuid references public.profiles (id) on delete set null, -- direct boss (first approver)
  is_senior boolean not null default false,   -- senior management: day-off goes straight to CEO
  is_ceo boolean not null default false,
  is_admin boolean not null default false,
  is_finance boolean not null default false,  -- read-only view of day-off records and documents
  schedule_editor_stations text[] not null default '{}', -- stations whose schedule this person may edit
  signature text,                             -- saved signature (data URL), reused for one-tap approvals
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index on public.profiles (station_id);
create index on public.profiles (manager_id);

-- Only one CEO.
create unique index profiles_one_ceo on public.profiles ((true)) where is_ceo;

-- Helpers used by row level security. security definer so they can read profiles without recursion.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin and active from profiles where id = auth.uid()), false)
$$;

create or replace function public.my_station() returns text
language sql stable security definer set search_path = public as $$
  select station_id from profiles where id = auth.uid() and active
$$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active)
$$;

alter table public.stations enable row level security;
alter table public.profiles enable row level security;

create policy "stations readable by staff" on public.stations
  for select to authenticated using (public.is_active_user());

-- Staff can see the employee directory (names, stations). Writes go through admin server actions.
create policy "profiles readable by staff" on public.profiles
  for select to authenticated using (public.is_active_user());

create policy "profiles editable by admin" on public.profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Employees may update only their own saved signature and phone.
create policy "own profile signature" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create or replace function public.protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and auth.uid() is not null then
    -- non-admins may change only signature and phone
    new.email := old.email; new.full_name := old.full_name; new.station_id := old.station_id;
    new.manager_id := old.manager_id; new.is_senior := old.is_senior; new.is_ceo := old.is_ceo;
    new.is_admin := old.is_admin; new.is_finance := old.is_finance;
    new.schedule_editor_stations := old.schedule_editor_stations; new.active := old.active;
  end if;
  return new;
end $$;

create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- Home page announcements. station_id null = everyone.
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  station_id text references public.stations (id),
  expires_on date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.announcements enable row level security;

create policy "announcements for my station" on public.announcements
  for select to authenticated using (
    public.is_admin()
    or (public.is_active_user() and (station_id is null or station_id = public.my_station()))
  );

create policy "announcements managed by admin" on public.announcements
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
