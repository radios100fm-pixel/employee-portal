-- Documents employees send to finance (טופס 101, אישורי מחלה, ימי מילואים).

-- Who receives documents for each finance group (stations.finance_group).
create table public.finance_recipients (
  finance_group text not null,
  email text not null,
  primary key (finance_group, email)
);

insert into public.finance_recipients (finance_group, email) values
  ('100', 'itay.levy@100fm.co.il'),
  ('100', 'nechama@100fm.co.il'),
  ('100', 'shiri@100fm.co.il'),
  ('91_891', 'tami@91fm.co.il');

alter table public.finance_recipients enable row level security;
create policy "recipients readable by staff" on public.finance_recipients
  for select to authenticated using (public.is_active_user());
create policy "recipients managed by admin" on public.finance_recipients
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create type public.finance_doc_type as enum ('form101', 'sick', 'reserve');

create table public.finance_documents (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id) on delete cascade,
  station_id text not null references public.stations (id),
  doc_type public.finance_doc_type not null,
  start_date date,                 -- sick / reserve duty dates
  end_date date,
  notes text,
  files jsonb not null,            -- [{ "path": "...", "name": "...", "size": 123 }]
  sent_to text[] not null,
  emailed boolean not null default false,
  created_at timestamptz not null default now()
);

create index on public.finance_documents (employee_id, created_at desc);
create index on public.finance_documents (created_at desc);

create or replace function public.is_finance_or_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (is_admin or is_finance) from profiles where id = auth.uid()), false)
$$;

alter table public.finance_documents enable row level security;
create policy "finance docs readable" on public.finance_documents
  for select to authenticated using (employee_id = auth.uid() or public.is_finance_or_admin());
-- Inserts go through a server action (service role).

-- Private storage bucket. Files live under <user id>/..., uploaded straight from the browser.
insert into storage.buckets (id, name, public, file_size_limit)
values ('finance-docs', 'finance-docs', false, 15728640)
on conflict (id) do nothing;

create policy "upload own finance files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'finance-docs' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_user());

create policy "read own or finance files" on storage.objects
  for select to authenticated
  using (bucket_id = 'finance-docs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_finance_or_admin()));
