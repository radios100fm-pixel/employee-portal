import Link from "next/link";
import { notFound } from "next/navigation";
import Icon from "@/components/Icon";
import SignaturePad from "@/components/SignaturePad";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { STATUS, fmtDateTime, fmtDays, fmtRange } from "@/lib/dayoff";
import type { DayoffRequest, Profile, Station } from "@/lib/types";
import { cancelDayoff, decideDayoff } from "../actions";

export const dynamic = "force-dynamic";

export default async function DayoffDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sent?: string; reject?: string; sign?: string }>;
}) {
  const me = await requireProfile();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("dayoff_requests").select("*").eq("id", id).maybeSingle();
  if (!data) notFound(); // also when row level security hides it
  const r = data as DayoffRequest;

  const ids = [r.employee_id, r.manager_id, r.ceo_id, r.rejected_by].filter(Boolean) as string[];
  const [{ data: people }, { data: station }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").in("id", ids),
    supabase.from("stations").select("*").eq("id", r.station_id).single(),
  ]);
  const name = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p.full_name]));

  const canDecide = (r.status === "pending_manager" && r.manager_id === me.id) || (r.status === "pending_ceo" && me.is_ceo);
  const canCancel = r.employee_id === me.id && !["rejected", "cancelled"].includes(r.status) && r.end_date >= new Date().toISOString().slice(0, 10);
  const needSign = canDecide && (!me.signature || sp.sign);

  const managerState = r.manager_signature ? "done" as const : r.status === "pending_manager" ? "now" as const : r.rejected_by === r.manager_id ? "no" as const : "wait" as const;
  const ceoState = r.status === "approved" && r.ceo_signature ? "done" as const : r.status === "pending_ceo" ? "now" as const : r.status === "rejected" && r.rejected_by !== r.manager_id ? "no" as const : "wait" as const;
  const steps = [
    { label: "הגשה", who: name.get(r.employee_id), at: r.created_at, sig: r.employee_signature, state: "done" as const },
    ...(r.manager_id ? [{
      label: r.approval_mode === "single" ? "מאשר/ת התחנה" : "מנהל/ת ישיר/ה", who: name.get(r.manager_id), at: r.manager_decided_at, sig: r.manager_signature, state: managerState,
    }] : []),
    // The CEO step appears in the chain, and when a single-approver station's request went to the CEO.
    ...(r.approval_mode !== "none" && (r.approval_mode === "chain" || !r.manager_id) ? [{
      label: "מנכ״ל", who: r.ceo_id ? name.get(r.ceo_id) : undefined, at: r.ceo_decided_at, sig: r.ceo_signature, state: ceoState,
    }] : []),
  ];
  const dot = { done: "bg-green-600 text-white", now: "bg-amber-100 text-amber-800 border border-amber-400", wait: "bg-gray-100 text-gray-400", no: "bg-red-600 text-white" };

  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/dayoff" className="text-sm text-gray-500 hover:underline">→ חזרה לבקשות</Link>
      {sp.sent && <div className="rounded-xl bg-green-50 border border-green-200 text-green-800 px-4 py-3 text-sm">הבקשה נשלחה. נעדכן אותך במייל כשתאושר.</div>}

      <div className="card p-6 space-y-5">
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <div className="text-sm text-gray-500">{name.get(r.employee_id)} · {(station as Station).name}</div>
            <h1 className="text-2xl font-extrabold">{fmtRange(r)}</h1>
            <div className="text-gray-600">{fmtDays(Number(r.days))}</div>
          </div>
          <span className={`text-sm font-semibold rounded-full px-3 py-1 ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
        </div>
        {r.notes && <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm whitespace-pre-line">{r.notes}</p>}
        {r.status === "rejected" && r.reject_reason && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">סיבת הדחייה: {r.reject_reason}</p>
        )}

        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center gap-3">
              <span className={`h-7 w-7 flex-none rounded-full text-xs font-bold flex items-center justify-center ${dot[s.state]}`}>
                {s.state === "done" ? <Icon name="check" className="h-4 w-4" /> : i + 1}
              </span>
              <div className="flex-1 text-sm">
                <div className="font-semibold">{s.label}{s.who && ` · ${s.who}`}</div>
                <div className="text-gray-500">
                  {s.state === "done" && s.at ? fmtDateTime(s.at) : s.state === "now" ? "ממתין" : s.state === "no" ? "נדחה" : ""}
                </div>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.sig && s.state === "done" && <img src={s.sig} alt={`חתימת ${s.label}`} className="h-10" />}
            </li>
          ))}
        </ol>

        {r.approval_mode === "none" && r.status === "approved" && (
          <p className="text-sm text-gray-500">בתחנה הזו לא נדרש אישור. החופשה נשלחה להנהלת החשבונות.</p>
        )}
        {r.is_senior && r.status === "approved" && (
          <p className="text-sm text-gray-500">{r.calendar_event_id ? "נוסף ליומן של המנכ״ל." : "לא נוסף ליומן (היומן עוד לא מחובר)."}</p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {r.status === "approved" && (
            <Link href={`/dayoff/${r.id}/print`} target="_blank" className="btn-secondary">הדפסה / PDF</Link>
          )}
          {canCancel && (
            <form action={cancelDayoff}>
              <input type="hidden" name="id" value={r.id} />
              <button className="btn-secondary text-red-700">ביטול הבקשה</button>
            </form>
          )}
        </div>
      </div>

      {canDecide && (
        <div className="card p-6 space-y-5">
          <h2 className="text-lg font-bold">ההחלטה שלך</h2>
          <form action={decideDayoff} className="space-y-3">
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="decision" value="approve" />
            {needSign && (
              <div>
                <div className="text-sm font-semibold mb-1.5">חתימה (נשמרת, ובפעם הבאה האישור בלחיצה אחת)</div>
                <SignaturePad name="signature" initial={null} />
              </div>
            )}
            <button className="w-full flex items-center justify-center gap-2 rounded-2xl bg-green-600 hover:bg-green-700 text-white font-bold min-h-12 text-base">
              <Icon name="check" /> אישור
            </button>
          </form>
          <details open={!!sp.reject} className="rounded-xl border border-gray-200 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-gray-700">דחיית הבקשה</summary>
            <form action={decideDayoff} className="space-y-2 mt-3">
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="decision" value="reject" />
              <textarea name="reason" rows={2} placeholder="סיבה (לא חובה, תוצג לעובד/ת)" className="input" />
              <button className="btn-secondary text-red-700">דחייה</button>
            </form>
          </details>
        </div>
      )}
    </div>
  );
}
