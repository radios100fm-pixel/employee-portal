import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAIL_TITLE, buildReport, hebrewMonth, logKey, type MailKind } from "@/lib/report";
import { fmtDate, fmtDateTime } from "@/lib/dayoff";
import type { Station } from "@/lib/types";
import { sendReportNow } from "./actions";

export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const me = await requireProfile();
  if (!me.is_admin) redirect(me.is_finance ? "/archive" : "/");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "")
    ? sp.month!
    : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date()).slice(0, 7);

  const supabase = await createClient();
  const [{ data: stations }, { data: sent }] = await Promise.all([
    supabase.from("stations").select("*").order("sort"),
    supabase.from("monthly_reports").select("*").eq("month", month),
  ]);
  const groups = [...new Set(((stations ?? []) as Station[]).map((s) => s.finance_group))];
  const admin = createAdminClient();
  const reports = await Promise.all(groups.map(async (g) => ({ group: g, ...(await buildReport(admin, month, g)) })));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">דוח היעדרויות חודשי</h1>
          <p className="text-sm text-gray-500">ביום האחרון של כל חודש יוצאים להנהלת החשבונות שלושה מיילים: ימי חופש, ימי מחלה ומילואים, ודוחות שעות. כל היעדרות נספרת בחודש שבו היא קורית.</p>
        </div>
        <form className="flex items-end gap-2">
          <label className="text-sm font-semibold">חודש<input type="month" name="month" defaultValue={month} className="input mt-1" /></label>
          <button className="btn-secondary">הצגה</button>
        </form>
      </div>

      {reports.map(({ group, rows, stations: st }) => {
        const mails = (Object.keys(MAIL_TITLE) as MailKind[]).map((k) => ({
          k, at: (sent ?? []).find((x) => x.finance_group === logKey(group, k))?.sent_at as string | undefined,
        }));
        const wasSent = mails.some((x) => x.at);
        return (
          <section key={group} className="card p-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-gray-100">
              <div>
                <div className="font-bold">{st.map((s) => s.name).join(" + ")} · {hebrewMonth(month)}</div>
                <div className="text-sm text-gray-500">
                  {rows.length} רשומות · {mails.map((x) => `${MAIL_TITLE[x.k]}: ${x.at ? `נשלח ${fmtDateTime(x.at)}` : "עוד לא נשלח"}`).join(" · ")}
                </div>
              </div>
              <div className="flex gap-2">
                <a href={`/reports/print?month=${month}&group=${group}`} target="_blank" className="btn-secondary">הדפסת כל הטפסים</a>
                <a href={`/reports/csv?month=${month}&group=${group}`} className="btn-secondary">הורדה ל-Excel</a>
                <form action={sendReportNow}>
                  <input type="hidden" name="month" value={month} />
                  <input type="hidden" name="group" value={group} />
                  <button className="btn-primary">{wasSent ? "שליחת 3 המיילים שוב" : "שליחת 3 המיילים עכשיו"}</button>
                </form>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-500 text-right">
                  <tr><th className="p-3 font-medium">עובד/ת</th><th className="p-3 font-medium">תחנה</th><th className="p-3 font-medium">סוג</th><th className="p-3 font-medium">תאריכים</th><th className="p-3 font-medium">ימים בחודש</th></tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-t border-gray-100">
                      <td className="p-3 font-medium">{r.employee}</td>
                      <td className="p-3">{r.station}</td>
                      <td className="p-3">{r.kind}</td>
                      <td className="p-3 whitespace-nowrap">{fmtDate(r.from)}{r.to !== r.from && ` – ${fmtDate(r.to)}`}</td>
                      <td className="p-3">{r.daysInMonth}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-gray-500">אין היעדרויות בחודש הזה</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
