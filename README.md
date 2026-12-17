# פורטל העובדים · 100FM / 91FM / 89.1FM

Employee portal for the three stations: day-off requests, documents to finance, weekly schedules.
Hebrew, right-to-left, mobile first.

Stack: Next.js 15 (App Router) · Supabase (Postgres, auth, storage) · Tailwind · hosted on Vercel.

## Status

- [x] Base: login with an emailed code, employee management, roles, home page announcements, "on air now"
- [x] Day-off requests (manager → CEO approvals, signature, PDF, CEO Google Calendar)
- [ ] Documents to finance (101, sick days, reserve duty → 100 or 91/891 finance)
- [ ] Drag-and-drop weekly schedule

## Setup

1. Create a Supabase project (region: EU). In **SQL editor**, run every file in `supabase/migrations/` in order.
2. **Authentication → Email templates → Magic link**: make the body show the code, e.g.
   `<h2>קוד הכניסה שלך לפורטל</h2><p style="font-size:28px;letter-spacing:6px"><b>{{ .Token }}</b></p>`
3. **Authentication → Sign in / Providers**: turn off "Allow new users to sign up" (only admins add employees).
4. Copy `.env.example` to `.env.local` and fill in the three keys from **Project settings → API**.
5. Create the first admin:
   `node --env-file=.env.local scripts/create-admin.mjs you@100fm.co.il "Full Name" 100fm`
6. `npm install && npm run dev`, open http://localhost:3000, log in, add employees under **עובדים**.

On Vercel, import the repository and set the same three environment variables.

## Roles

| Flag | Meaning |
|---|---|
| `manager_id` | Direct boss, first approver of day-off requests |
| `is_senior` | Senior management: day-off goes straight to the CEO |
| `is_ceo` | Final approver (only one) |
| `is_finance` | Read-only access to day-off records and finance documents |
| `is_admin` | Manages employees and announcements |
| `schedule_editor_stations` | Stations whose schedule this person may edit |

`src/data/schedule-seed.json` holds the starting weekly schedules (from the EPG export); it moves into the database in the schedule step.
