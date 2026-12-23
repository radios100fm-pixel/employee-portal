import Link from "next/link";
import { notFound } from "next/navigation";
import Icon from "@/components/Icon";
import SignaturePad from "@/components/SignaturePad";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { HOURS_STATUS, monthLabel, type HoursReport } from "@/lib/hours";
import { fmtDateTime } from "@/lib/dayoff";
import type { Profile } from "@/lib/types";
import HoursTable from "../HoursTable";
import { decideHours } from "../actions";

export const dynamic = "force-dynamic";

export default async function HoursDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ reject?: string; sign?: string }>;
}) {
  const me = await requireProfile();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("hours_reports").select("*").eq("id", id).maybeSingle();
  if (!data) notFound(); // also when row level security hides it
  const r = data as HoursReport;
  const [{ data: people }, { data: station }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").in("id", [r.employee_id, r.manager_id].filter(Boolean) as string[]),
    supabase.from("stations").select("name").eq("id", r.station_id).single(),
  ]);
  const name = new Map(((people ?? []) as Pick<Profile, "id" | "full_name">[]).map((p) => [p.id, p.full_name]));
  const isApprover = r.manager_id === me.id;
  const canApprove = isApprover && r.status === "pending";
  const canReturn = isApprover && (r.status === "pending" || r.status === "approved");
  const manager = r.manager_id ? name.get(r.manager_id) : "";

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/hours" className="text-sm text-gray-500 hover:underline">→ חזרה לדוחות השעות</Link>
      <div className="card p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <div className="text-sm text-gray-500">דוח שעות · {station?.name}</div>
            <h1 className="text-2xl font-extrabold">{name.get(r.employee_id)} · {monthLabel(r.month)}</h1>
          </div>
          <span className={`text-sm font-semibold rounded-full px-3 py-1 ${HOURS_STATUS[r.status].cls}`}>{HOURS_STATUS[r.status].label}</span>
        </div>
        <ul className="text-sm text-gray-600 space-y-1">
          {r.submitted_at && <li>{r.auto_submitted ? "נשלח אוטומטית בסוף החודש" : "נשלח על ידי העובד/ת"}: {fmtDateTime(r.submitted_at)}</li>}
          {r.status === "pending" && <li>ממתין לאישור של {manager}</li>}
          {r.status === "approved" && r.decided_at && <li>אושר על ידי {manager}: {fmtDateTime(r.decided_at)}</li>}
          {r.status === "approved" && (
            <li>{r.finance_pending ? "המייל להנהלת החשבונות עוד לא נשלח, ננסה שוב הערב." : r.finance_sent_at && `נשלח להנהלת החשבונות: ${fmtDateTime(r.finance_sent_at)}`}</li>
          )}
        </ul>
        {r.status === "rejected" && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">הוחזר לתיקון: {r.reject_reason}</p>}
        <HoursTable r={r} />
        <a href={`/hours/${r.id}/pdf`} target="_blank" className="btn-secondary">הדפסה / PDF</a>
      </div>

      {canReturn && (
        <div className="card p-4 sm:p-6 space-y-5">
          {canApprove && (
            <form action={decideHours} className="space-y-3">
              <h2 className="text-lg font-bold">ההחלטה שלך</h2>
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="decision" value="approve" />
              <input type="hidden" name="submitted_at" value={r.submitted_at ?? ""} />
              <label className="block text-sm font-semibold">
                הערות שלך (לא חובה)
                <textarea name="manager_notes" rows={2} maxLength={300} className="input mt-1.5 bg-gray-50 font-normal" />
                <span className="mt-1 block font-normal text-gray-500">ההערות יופיעו בדוח, ויישלחו לעובד/ת ולהנהלת החשבונות.</span>
              </label>
              {(!me.signature || sp.sign) && (
                <div>
                  <div className="text-sm font-semibold mb-1.5">חתימה (נשמרת, ובפעם הבאה האישור בלחיצה אחת)</div>
                  <SignaturePad name="signature" initial={null} />
                </div>
              )}
              <button className="w-full flex items-center justify-center gap-2 rounded-2xl bg-green-600 hover:bg-green-700 text-white font-bold min-h-12 text-base">
                <Icon name="check" /> אישור ושליחה להנהלת החשבונות
              </button>
            </form>
          )}
          <details open={!!sp.reject} className="rounded-xl border border-gray-200 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-gray-700">
              {r.status === "approved" ? "נמצאה טעות? החזרת הדוח המאושר לתיקון" : "החזרה לתיקון"}
            </summary>
            <form action={decideHours} className="space-y-2 mt-3">
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="decision" value="reject" />
              <textarea name="reason" rows={2} required maxLength={500} aria-label="מה צריך לתקן" placeholder="מה צריך לתקן? (יוצג לעובד/ת)" className="input" />
              <button className="btn-secondary text-red-700">החזרה לעובד/ת</button>
            </form>
          </details>
        </div>
      )}
    </div>
  );
}
