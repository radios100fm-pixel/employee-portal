-- Monthly hours reports (דוחות שעות) for employees who are paid by the hour.
-- Flow: the employee fills the month → manager approves → PDF is emailed to the station's finance team.
-- On the last day of the month a report that wasn't sent yet goes to the manager automatically.

alter table public.profiles add column is_hourly boolean not null default false;

-- Same as in 0001, plus is_hourly: only an admin decides who is paid by the hour.
create or replace function public.protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and auth.uid() is not null then
    -- non-admins may change only signature and phone
    new.email := old.email; new.full_name := old.full_name; new.station_id := old.station_id;
    new.manager_id := old.manager_id; new.is_senior := old.is_senior; new.is_ceo := old.is_ceo;
    new.is_admin := old.is_admin; new.is_finance := old.is_finance;
    new.schedule_editor_stations := old.schedule_editor_stations; new.active := old.active;
    new.is_hourly := old.is_hourly;
  end if;
  return new;
end $$;

create table public.hours_reports (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id) on delete cascade,
  station_id text not null references public.stations (id),     -- snapshot, refreshed on submit
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'), -- 'YYYY-MM'
  entries jsonb not null default '[]',                          -- [{ "date": "2026-12-03", "start": "16:00", "end": "20:00" }]
  total_minutes int not null default 0,
  notes text,
  status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected')),
  employee_signature text,                                      -- null when sent automatically
  auto_submitted boolean not null default false,
  submitted_at timestamptz,
  manager_id uuid references public.profiles (id) on delete set null, -- who approves; set on submit
  manager_signature text,
  decided_at timestamptz,
  reject_reason text,
  finance_sent_at timestamptz,                                  -- last time the approved report was emailed to finance
  finance_pending boolean not null default false,               -- approved, email to finance not sent yet (retried daily)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, month)
);

create index on public.hours_reports (month);
create index on public.hours_reports (manager_id, status);

alter table public.hours_reports enable row level security;

-- Reads: my own reports; once sent, also the manager it was sent to, and CEO / finance / admin.
-- All writes go through server actions using the service role, which enforce the flow.
create policy "hours readable" on public.hours_reports
  for select to authenticated using (
    (employee_id = auth.uid() and public.is_active_user())
    or (status <> 'draft' and ((manager_id = auth.uid() and public.is_active_user()) or public.can_see_all_dayoffs()))
  );

grant select on public.hours_reports to authenticated;
grant all on public.hours_reports to service_role;
