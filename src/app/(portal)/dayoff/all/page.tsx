import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { STATUS, fmtDays, fmtRange } from "@/lib/dayoff";
import type { DayoffRequest, DayoffStatus, Profile, Station } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AllDayoffs({ searchParams }: {
  searchParams: Promise<{ month?: string; station?: string; status?: string }>;
}) {
  const me = await requireProfile();
  if (!(me.is_ceo || me.is_finance || me.is_admin)) redirect("/dayoff");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : new Date().toISOString().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

  const supabase = await createClient();
  let q = supabase.from("dayoff_requests").select("*").lte("start_date", last).gte("end_date", first).order("start_date");
  if (sp.station) q = q.eq("station_id", sp.station);
  if (sp.status && sp.status in STATUS) q = q.eq("status", sp.status);
  const [{ data }, { data: people }, { data: stations }] = await Promise.all([
    q,
    supabase.from("profiles").select("id, full_name"),
    supabase.from("stations").select("*").order("sort"),
  ]);
  const rows = (data ?? []) as DayoffRequest[];
  const name = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p.full_name]));
  const st = (stations ?? []) as Station[];
  const stationName = new Map(st.map((s) => [s.id, s.name]));
  const approvedDays = rows.filter((r) => r.status === "approved").reduce((a, r) => a + Number(r.days), 0);

  return (
    <div className="space-y-4">
      <Link href="/dayoff" className="text-sm text-gray-500 hover:underline">→ חזרה</Link>
      <h1 className="text-2xl font-extrabold">כל בקשות החופשה</h1>
      <form className="card flex flex-wrap items-end gap-3 p-4">
        <label className="text-sm font-semibold">חודש<input type="month" name="month" defaultValue={month} className="input mt-1" /></label>
        <label className="text-sm font-semibold">תחנה
          <select name="station" defaultValue={sp.station ?? ""} className="input mt-1">
            <option value="">הכל</option>
            {st.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">סטטוס
          <select name="status" defaultValue={sp.status ?? ""} className="input mt-1">
            <option value="">הכל</option>
            {(Object.keys(STATUS) as DayoffStatus[]).map((k) => <option key={k} value={k}>{STATUS[k].label}</option>)}
          </select>
        </label>
        <button className="btn-primary">סינון</button>
      </form>
      <div className="text-sm text-gray-600">{rows.length} בקשות · {approvedDays} ימי חופשה מאושרים בחודש</div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-right">
            <tr><th className="p-3 font-medium">עובד/ת</th><th className="p-3 font-medium">תחנה</th><th className="p-3 font-medium">תאריכים</th><th className="p-3 font-medium">ימים</th><th className="p-3 font-medium">סטטוס</th><th className="p-3"></th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-gray-100 hover:bg-gray-50">
                <td className="p-3"><Link href={`/dayoff/${r.id}`} className="font-medium hover:underline">{name.get(r.employee_id)}</Link></td>
                <td className="p-3">{stationName.get(r.station_id)}</td>
                <td className="p-3">{fmtRange(r)}</td>
                <td className="p-3">{fmtDays(Number(r.days))}</td>
                <td className="p-3"><span className={`text-xs font-semibold rounded-full px-2.5 py-1 ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span></td>
                <td className="p-3">{r.status === "approved" && <Link href={`/dayoff/${r.id}/print`} target="_blank" className="text-rose-700 hover:underline whitespace-nowrap">הדפסה</Link>}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-gray-500">אין בקשות בחודש הזה</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
