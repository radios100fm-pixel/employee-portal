import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { HOURS_STATUS, fmtDecimal, fmtMinutes, isMonth, monthLabel, type HoursReport } from "@/lib/hours";
import { fmtDateTime } from "@/lib/dayoff";
import { ilToday } from "@/lib/shifts";
import type { Profile, Station } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Finance, admins and the CEO: every hourly employee in a month, including who hasn't sent a report. */
export default async function AllHours({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const me = await requireProfile();
  if (!(me.is_finance || me.is_admin || me.is_ceo)) redirect("/hours");
  const sp = await searchParams;
  const month = isMonth(sp.month) ? sp.month : ilToday().slice(0, 7);
  const supabase = await createClient();
  const [{ data: reports }, { data: people }, { data: stations }] = await Promise.all([
    supabase.from("hours_reports").select("*").eq("month", month).neq("status", "draft"),
    supabase.from("profiles").select("id, full_name, station_id, is_hourly, active"),
    supabase.from("stations").select("*"),
  ]);
  const profiles = (people ?? []) as Pick<Profile, "id" | "full_name" | "station_id" | "is_hourly" | "active">[];
  const byEmployee = new Map(((reports ?? []) as HoursReport[]).map((r) => [r.employee_id, r]));
  const stationName = new Map(((stations ?? []) as Station[]).map((s) => [s.id, s.name]));
  const nameOf = new Map(profiles.map((p) => [p.id, p.full_name]));
  const rows = profiles.filter((p) => byEmployee.has(p.id) || (p.is_hourly && p.active))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "he"));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">דוחות שעות · {monthLabel(month)}</h1>
          <p className="text-sm text-gray-500">ביום האחרון של החודש כל הדוחות נשלחים להנהלת החשבונות במייל אחד. דוח שמאושר אחר כך נשלח מיד.</p>
        </div>
        <form className="flex items-end gap-2">
          <label className="text-sm font-semibold">חודש<input type="month" name="month" defaultValue={month} className="input mt-1" /></label>
          <button className="btn-secondary">הצגה</button>
        </form>
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-right">
            <tr>{["עובד/ת", "תחנה", "שעות", "מצב", "מאשר/ת", "נשלח לכספים", ""].map((h, i) => <th key={i} className="p-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const r = byEmployee.get(p.id);
              return (
                <tr key={p.id} className="border-t border-gray-100">
                  <td className="p-3 font-medium">{r ? <Link href={`/hours/${r.id}`} className="text-rose-700 hover:underline">{p.full_name}</Link> : p.full_name}</td>
                  <td className="p-3">{stationName.get(r?.station_id ?? p.station_id)}</td>
                  <td className="p-3 whitespace-nowrap">{r && <>{fmtMinutes(r.total_minutes)} <span className="text-gray-500">({fmtDecimal(r.total_minutes)})</span></>}</td>
                  <td className="p-3">
                    <span className={`text-xs font-semibold rounded-full px-2.5 py-1 whitespace-nowrap ${r ? HOURS_STATUS[r.status].cls : HOURS_STATUS.draft.cls}`}>{r ? HOURS_STATUS[r.status].label : "עוד לא נשלח"}</span>
                  </td>
                  <td className="p-3">{r?.manager_id && nameOf.get(r.manager_id)}</td>
                  <td className="p-3 whitespace-nowrap">{r?.finance_sent_at && fmtDateTime(r.finance_sent_at)}</td>
                  <td className="p-3">{r && <a href={`/hours/${r.id}/pdf`} target="_blank" className="font-semibold text-rose-700 hover:underline whitespace-nowrap">הדפסה / PDF</a>}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-gray-500">אין עובדים עם שכר שעתי. מסמנים אותם בדף העובדים.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
