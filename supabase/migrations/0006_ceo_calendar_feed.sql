-- Private calendar feed (iCal) of approved senior-management days off, for the CEO's Google Calendar.
-- The CEO subscribes once to https://<portal>/api/calendar/<token>; the token is the only protection.
create table public.app_settings (
  key text primary key,
  value text not null
);
alter table public.app_settings enable row level security;
-- No policies: only the service role (server code) reads it.

insert into public.app_settings (key, value)
values ('ceo_calendar_token', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;
