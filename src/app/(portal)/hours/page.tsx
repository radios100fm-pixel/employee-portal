import Link from "next/link";
import { redirect } from "next/navigation";
import Icon from "@/components/Icon";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hoursApprover } from "@/lib/hours-flow";
import { HOURS_STATUS, addMonths, fmtMinutes, inWindow, isMonth, monthLabel, type HoursReport } from "@/lib/hours";
import { fmtDateTime } from "@/lib/dayoff";
import { ilToday } from "@/lib/shifts";
import type { Profile } from "@/lib/types";
import HoursForm from "./HoursForm";
import HoursTable from "./HoursTable";
import { withdrawHours } from "./actions";

export const dynamic = "force-dynamic";

const Badge = ({ r }: { r: HoursReport }) => (
  <span className={`text-xs font-semibold rounded-full px-2.5 py-1 whitespace-nowrap ${HOURS_STATUS[r.status].cls}`}>{HOURS_STATUS[r.status].label}</span>
);

export default async function HoursPage({ searchParams }: { searchParams: Promise<{ month?: string; sent?: string }> }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const today = ilToday();
  const current = today.slice(0, 7);
  const month = isMonth(sp.month) && inWindow(sp.month, current) ? sp.month : current;

  const supabase = await createClient();
  const [{ data: mineRows }, { data: toMeRows }, approver] = await Promise.all([
    supabase.from("hours_reports").select("*").eq("employee_id", me.id).order("month", { ascending: false }),
    supabase.from("hours_reports").select("*").eq("manager_id", me.id).neq("employee_id", me.id).neq("status", "draft")
      .order("month", { ascending: false }).order("submitted_at", { ascending: false }).limit(60),
    me.is_hourly ? hoursApprover(createAdminClient(), me) : null,
  ]);
  const mine = (mineRows ?? []) as HoursReport[];
  const toMe = (toMeRows ?? []) as HoursReport[];
  const seeAll = me.is_finance || me.is_admin || me.is_ceo;
  if (!me.is_hourly && mine.length === 0 && toMe.length === 0) redirect(seeAll ? "/hours/all" : "/");

  const ids = [...new Set(toMe.map((r) => r.employee_id))];
  const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const name = new Map(((people ?? []) as Pick<Profile, "id" | "full_name">[]).map((p) => [p.id, p.full_name]));

  const pending = toMe.filter((r) => r.status === "pending");
  const decided = toMe.filter((r) => r.status !== "pending");
  const report = mine.find((r) => r.month === month) ?? null;
  const editable = !report || report.status === "draft" || report.status === "rejected";
  const past = mine.filter((r) => r.entries.length > 0 && r.month !== month);
  const prev = addMonths(month, -1);
  const next = addMonths(month, 1);

  return (
    <div className="space-y-6">
      {seeAll && <div className="flex justify-end"><Link href="/hours/all" className="text-sm font-semibold text-rose-700 hover:underline">כל דוחות השעות ←</Link></div>}

      {pending.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-extrabold">דוחות שעות לאישורך ({pending.length})</h2>
          {pending.map((r) => (
            <Link key={r.id} href={`/hours/${r.id}`} className="card flex flex-wrap items-center justify-between gap-3 p-4 hover:border-rose-300 transition">
              <span>
                <span className="block font-bold">{name.get(r.employee_id)}</span>
                <span className="block text-sm text-gray-600">{monthLabel(r.month)} · {fmtMinutes(r.total_minutes)} שעות{r.auto_submitted && " · נשלח אוטומטית"}</span>
              </span>
              <span className="flex items-center rounded-2xl bg-green-600 text-white font-bold px-5 min-h-12">לבדיקה ואישור</span>
            </Link>
          ))}
        </section>
      )}

      <div className="flex flex-wrap gap-5 items-start">
        {me.is_hourly && (
          <section className="card flex-[1_1_480px] min-w-0 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="flex items-center gap-2.5 text-2xl font-extrabold">
                <span className="h-10 w-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center"><Icon name="clock" /></span>
                דוח שעות
              </h1>
              {report && report.status !== "draft" && <Badge r={report} />}
            </div>
            <nav aria-label="בחירת חודש" className="flex items-center justify-between rounded-xl bg-gray-100 p-1">
              <MonthLink month={prev} on={inWindow(prev, current)}>→ {monthLabel(prev)}</MonthLink>
              <span className="font-bold">{monthLabel(month)}</span>
              <MonthLink month={next} on={inWindow(next, current)}>{monthLabel(next)} ←</MonthLink>
            </nav>

            {sp.sent && report?.status === "pending" && (
              <div className="rounded-xl bg-green-50 border border-green-200 text-green-800 px-4 py-3 text-sm">הדוח נשלח לאישור. נעדכן אותך במייל.</div>
            )}
            {report?.status === "rejected" && (
              <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800"><b>הדוח הוחזר לתיקון:</b> {report.reject_reason}</p>
            )}
            {editable ? (
              <HoursForm key={month} month={month} today={today} initial={report?.entries ?? []} initialNotes={report?.notes ?? ""}
                savedSignature={me.signature} canSubmit={month <= current} approver={approver?.full_name ?? "לא הוגדר מנהל/ת"} />
            ) : (
              <>
                <p className="text-sm text-gray-500">
                  {report.auto_submitted ? "נשלח אוטומטית" : "נשלח"} ב-{fmtDateTime(report.submitted_at!)}
                  {report.status === "approved" && report.decided_at && ` · אושר ב-${fmtDateTime(report.decided_at)}`}
                </p>
                <HoursTable r={report} />
                <div className="flex flex-wrap gap-2">
                  <a href={`/hours/${report.id}/pdf`} target="_blank" className="btn-secondary">הדפסה / PDF</a>
                  {report.status === "pending" && (
                    <form action={withdrawHours}>
                      <input type="hidden" name="id" value={report.id} />
                      <button className="btn-secondary">משיכה חזרה לתיקון</button>
                    </form>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        <div className="flex-[1_1_300px] space-y-6">
          {(me.is_hourly || past.length > 0) && (
            <section className="space-y-3">
              <h2 className="text-xl font-bold">הדוחות שלי</h2>
              {past.map((r) => (
                <ReportCard key={r.id} r={r} title={monthLabel(r.month)}
                  href={me.is_hourly && inWindow(r.month, current) ? `/hours?month=${r.month}` : `/hours/${r.id}`} />
              ))}
              {past.length === 0 && <div className="card text-center text-gray-500">דוחות של חודשים אחרים יופיעו כאן.</div>}
            </section>
          )}
          {decided.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xl font-bold">דוחות שטיפלת בהם</h2>
              {decided.map((r) => <ReportCard key={r.id} r={r} title={`${name.get(r.employee_id)} · ${monthLabel(r.month)}`} href={`/hours/${r.id}`} />)}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function ReportCard({ r, title, href }: { r: HoursReport; title: string; href: string }) {
  return (
    <Link href={href} className="card block p-4 hover:border-rose-300 transition">
      <div className="flex justify-between items-center gap-2"><span className="font-bold">{title}</span><Badge r={r} /></div>
      <div className="text-sm text-gray-500 mt-1">{fmtMinutes(r.total_minutes)} שעות</div>
    </Link>
  );
}

function MonthLink({ month, on, children }: { month: string; on: boolean; children: React.ReactNode }) {
  const cls = "flex min-h-10 items-center rounded-lg px-3 text-sm";
  return on
    ? <Link href={`/hours?month=${month}`} prefetch={false} className={`${cls} font-semibold hover:bg-white`}>{children}</Link>
    : <span aria-disabled="true" className={`${cls} text-gray-400`}>{children}</span>;
}
