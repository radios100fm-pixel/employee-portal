-- Legal documents every employee must confirm reading (e.g. cameras notice, office conduct /
-- sexual harassment prevention policy). A confirmation is valid for 365 days and for the
-- document's current version; publishing a new version asks everyone to confirm again.

create table public.legal_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',     -- text shown in the portal (optional when a PDF is attached)
  file_path text,                    -- PDF in the legal-docs bucket (optional)
  file_name text,
  version int not null default 1,
  published boolean not null default false, -- drafts aren't required from anyone yet
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

create table public.legal_acks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.legal_documents (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  version int not null,
  full_name text not null,           -- the name as it was at confirmation time
  acknowledged_at timestamptz not null default now()
);
create index on public.legal_acks (user_id, document_id, acknowledged_at desc);

alter table public.legal_documents enable row level security;
alter table public.legal_acks enable row level security;

create policy "legal docs readable by staff" on public.legal_documents
  for select to authenticated using (public.is_active_user() and (published or public.is_admin()));
create policy "legal docs managed by admin" on public.legal_documents
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Employees add their own confirmations; nobody edits or deletes them (the record is the proof).
create policy "own legal ack insert" on public.legal_acks
  for insert to authenticated with check (user_id = auth.uid() and public.is_active_user());
create policy "legal acks readable by self or admin" on public.legal_acks
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- Private bucket for the documents' PDFs. Admins upload from the browser; staff read.
insert into storage.buckets (id, name, public, file_size_limit)
values ('legal-docs', 'legal-docs', false, 20971520)
on conflict (id) do nothing;

create policy "legal files readable by staff" on storage.objects
  for select to authenticated using (bucket_id = 'legal-docs' and public.is_active_user());
create policy "legal files upload by admin" on storage.objects
  for insert to authenticated with check (bucket_id = 'legal-docs' and public.is_admin());
create policy "legal files delete by admin" on storage.objects
  for delete to authenticated using (bucket_id = 'legal-docs' and public.is_admin());
