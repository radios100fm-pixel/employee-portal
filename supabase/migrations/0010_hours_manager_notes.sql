-- The manager can add notes when approving an hours report. Shown to the employee and to finance (page, PDF, emails).
alter table public.hours_reports add column manager_notes text;
