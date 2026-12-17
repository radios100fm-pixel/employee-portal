-- Day-off requests (בקשות חופשה).
-- Flow: regular employee → direct manager → CEO.  Senior management (or no manager / manager is CEO) → CEO only.

create type public.dayoff_status as enum ('pending_manager', 'pending_ceo', 'approved', 'rejected', 'cancelled');

create table public.dayoff_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id) on delete cascade,
  station_id text not null references public.stations (id),     -- snapshot at submit time
  start_date date not null,
  end_date date not null,
  half_day boolean not null default false,                      -- only for a single day
  days numeric(5,1) not null,
  notes text,
  employee_signature text not null,
  status public.dayoff_status not null,
  is_senior boolean not null default false,                     -- snapshot: senior → CEO calendar
  manager_id uuid references public.profiles (id) on delete set null,
  manager_signature text,
  manager_decided_at timestamptz,
  ceo_id uuid references public.profiles (id) on delete set null,
  ceo_signature text,
  ceo_decided_at timestamptz,
  rejected_by uuid references public.profiles (id) on delete set null,
  reject_reason text,
  calendar_event_id text,
  created_at timestamptz not null default now(),
  constraint dayoff_dates check (end_date >= start_date),
  constraint dayoff_half check (not half_day or start_date = end_date)
);

create index on public.dayoff_requests (employee_id, created_at desc);
create index on public.dayoff_requests (manager_id) where status = 'pending_manager';
create index on public.dayoff_requests (status);

create or replace function public.can_see_all_dayoffs() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (is_admin or is_ceo or is_finance) from profiles where id = auth.uid()), false)
$$;

alter table public.dayoff_requests enable row level security;

-- Reads: own requests, requests where I'm the manager, and everything for CEO / finance / admin.
-- All writes go through server actions using the service role, which enforce the flow.
create policy "dayoff readable" on public.dayoff_requests
  for select to authenticated using (
    employee_id = auth.uid() or manager_id = auth.uid() or public.can_see_all_dayoffs()
  );
