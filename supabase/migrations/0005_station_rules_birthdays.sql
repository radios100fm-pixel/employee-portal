-- Per-station day-off approval rules, birthdays, monthly finance report log.

-- chain  : employee → direct manager → CEO (senior management straight to CEO)   — 100FM
-- none   : no approval; approved on submit and sent to the station's finance team  — 91FM
-- single : one approver for the whole station (stations.approver_id)              — 89.1FM
alter table public.stations
  add column approval_mode text not null default 'chain' check (approval_mode in ('chain', 'none', 'single')),
  add column approver_id uuid references public.profiles (id) on delete set null;

update public.stations set approval_mode = 'none' where id = '91fm';
update public.stations set approval_mode = 'single' where id = '891fm';
-- 89.1FM approver (Vlad) is chosen by the admin under ניהול תחנות once his user exists.

alter table public.dayoff_requests
  add column approval_mode text not null default 'chain' check (approval_mode in ('chain', 'none', 'single'));

-- Admins manage station rules.
create policy "stations editable by admin" on public.stations
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Birthdays (month and day are what matter; year may be any).
alter table public.profiles add column birthday date;

-- Which monthly reports were already emailed (so a re-run doesn't send twice).
create table public.monthly_reports (
  month text not null,              -- 'YYYY-MM'
  finance_group text not null,
  sent_at timestamptz not null default now(),
  primary key (month, finance_group)
);
alter table public.monthly_reports enable row level security;
create policy "reports readable by finance" on public.monthly_reports
  for select to authenticated using (public.is_finance_or_admin());
