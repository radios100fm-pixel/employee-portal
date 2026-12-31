# הקונסולה · 100FM / 91FM / 89.1FM

Employee portal for the three stations: day-off requests, documents to finance, weekly schedules.
Hebrew, right-to-left, mobile first.

Stack: Next.js 15 (App Router) · Supabase (Postgres, auth, storage) · Tailwind · hosted on Vercel.

## Status

- [x] Base: login with an emailed code, employee management, roles, home page announcements, "on air now"
- [x] Day-off requests (manager → CEO approvals, signature, PDF, CEO Google Calendar)
- [x] Documents to finance (101, sick days, reserve duty → 100 or 91/891 finance)
- [x] Drag-and-drop weekly schedule

## Setup (go live)

1. **Supabase** (supabase.com, free plan, region EU Central). New project.
   - **SQL editor**: run the files in `supabase/migrations/` in order (or the combined `setup.sql`).
   - **Authentication → Sign in / Providers → Email**: turn off "Allow new users to sign up".
   - **Authentication → Email templates → Magic link**: put the code in the body, e.g.
     `<h2>קוד הכניסה שלך לקונסולה</h2><p style="font-size:28px;letter-spacing:6px"><b>{{ .Token }}</b></p>`
   - **Authentication → SMTP settings**: use the same SMTP as below, so login codes come from the company address.
2. **Email (SMTP)**: a mailbox for the portal (e.g. a Gmail/Workspace account with 2-step verification and an
   app password). Fills `SMTP_*` and `MAIL_FROM`.
3. **Vercel** (vercel.com, free plan): import this GitHub repository and add every variable from `.env.example`.
   `APP_URL` is the Vercel address (or your own domain later).
4. **First admin**: `node --env-file=.env.local scripts/create-admin.mjs you@100fm.co.il "Full Name" 100fm`,
   then log in and add everyone under **עובדים**.
5. **CEO calendar**: approved senior-management days off are published as a private calendar feed. An admin copies the
   link from **תחנות** (bottom of the page) and adds it once in the CEO's Google Calendar ("Other calendars → From URL").
   Optional instead: direct Google Calendar API (`GOOGLE_SERVICE_ACCOUNT_*`, `CEO_CALENDAR_ID`; the CEO shares the calendar
   with the service account, "Make changes to events").

Local development: `npm install`, fill `.env.local`, `npm run dev`.

## Station rules

Set under **תחנות** (admins): how day-off requests are approved per station (100FM: manager → CEO; 91FM: no approval,
sent straight to finance; 89.1FM: one station approver), who may edit each station's schedule, and the finance mailboxes.

## Monthly report

`/api/cron/monthly-report` runs daily (vercel.json, 16:00 UTC) and on the last day of each month (Israel time) emails each
finance team two separate emails: the approved days off, and the sick / reserve-duty days, that fall in that month, each with
an Excel (CSV) file. A third email, with all the hours reports in one PDF, goes out from the hours job (below). What failed is
sent again on the first three days of the next month. `monthly_reports` logs one row per email (`<finance group>:<kind>`).
Admins can view any month and send the three emails again under **דוח חודשי**.

## Finance archive

**ארכיון להדפסה** (`/archive`) is shown only to `is_finance` people (not to admins who aren't finance): per month, the days off,
sick / reserve documents, hours reports and 101 forms of the stations whose finance mailboxes include their email
(`src/lib/finance-access.ts`), each ready to print. It is built live from the portal's records, so corrections show at once.

## Hours reports

Employees ticked **שכר שעתי** (under **עובדים**) get **דוח שעות**: entry and exit times per day, from 4 months back to 2 months
ahead, saved while typing. The report goes to the direct manager (none set: the station's approver, otherwise the CEO), who
approves it or returns it with a reason. The station's finance mailboxes get one email at the end of the month with all the
reports in a printable A4 PDF (`src/lib/hours-pdf.ts`), those not approved yet marked as such; a report approved after that
email is sent on its own right away. All past reports are kept; finance, admins and the CEO see every month under **כל דוחות השעות**.

`/api/cron/hours-reports` runs daily (vercel.json, 20:00 UTC). On the last day of the month (Israel time) it sends every filled
report that wasn't sent yet, and reminds hourly employees whose month is empty. It also retries finance emails that failed.

## Legal documents

Admins add documents under **נהלים ואישורים** (a short summary, the text, a PDF, or any of them). A new document is a draft until it's published.
Every employee is asked to read each published document and tick "קראתי את המסמך". The portal is never locked: a card on
the home page and a badge in the menu remind until everything is read. A confirmation is valid for 365 days and for the
document's current version (editing with "ask everyone again", or the reconfirm button, starts a new version). The admin
page shows who confirmed and when, and warns about places in a text that still need filling in. Confirmations are never
edited or deleted. Text formatting: see `src/components/DocText.tsx`.

## Login

Email code (OTP), no passwords. Employees stay signed in for 365 days from the code login, then are asked to log in again
(the middleware checks the session's sign-in time; auth cookies last 365 days).

## Install on a phone

The login page shows **התקנה לנייד** on phones (hidden on computers and inside the installed app). On Android it opens the
browser's own install window; on iPhone, where Apple doesn't allow that, it shows the steps (Share → Add to Home Screen).
The app's name, colours and icons are in `src/app/manifest.ts` and `public/icons/`.

## Roles

| Flag | Meaning |
|---|---|
| `manager_id` | Direct boss, first approver of day-off requests |
| `is_senior` | Senior management: day-off goes straight to the CEO |
| `is_ceo` | Final approver (only one) |
| `is_finance` | Read-only access to day-off records and finance documents |
| `is_hourly` | Paid by the hour: fills the monthly hours report |
| `is_admin` | Manages employees and announcements |
| `schedule_editor_stations` | Stations whose schedule this person may edit |

The starting weekly schedules (from the stations' EPG export) are seeded by `supabase/migrations/0004_schedule.sql`.
