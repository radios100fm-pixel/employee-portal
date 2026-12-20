import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fmtDate, fmtDateTime, fmtDays } from "@/lib/dayoff";
import type { DayoffRequest, Profile, Station } from "@/lib/types";
import PrintButton from "./PrintButton";

export const dynamic = "force-dynamic";

export default async function PrintDayoff({ params }: { params: Promise<{ id: string }> }) {
  await requireProfile();
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("dayoff_requests").select("*").eq("id", id).maybeSingle();
  if (!data || data.status !== "approved") notFound();
  const r = data as DayoffRequest;
  const ids = [r.employee_id, r.manager_id, r.ceo_id].filter(Boolean) as string[];
  const [{ data: people }, { data: station }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").in("id", ids),
    supabase.from("stations").select("*").eq("id", r.station_id).single(),
  ]);
  const name = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p.full_name]));

  const Sig = ({ label, who, sig, at }: { label: string; who?: string; sig: string | null; at: string | null }) => (
    <div className="border-t border-gray-400 pt-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {sig && <img src={sig} alt="" className="h-14 mb-1" />}
      <div className="font-semibold">{label}: {who}</div>
      {at && <div className="text-sm text-gray-600">{fmtDateTime(at)}</div>}
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl bg-white p-10 print:p-0 space-y-8 text-[15px]">
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-3xl font-extrabold">טופס בקשת חופשה</h1>
          <div className="text-gray-600">{(station as Station).name}</div>
        </div>
        <PrintButton />
      </div>
      <table className="w-full border border-gray-300 [&_td]:border [&_td]:border-gray-300 [&_td]:p-3">
        <tbody>
          <tr><td className="w-40 font-semibold bg-gray-50">שם העובד/ת</td><td>{name.get(r.employee_id)}</td></tr>
          <tr><td className="font-semibold bg-gray-50">מתאריך</td><td>{fmtDate(r.start_date)}</td></tr>
          <tr><td className="font-semibold bg-gray-50">עד תאריך</td><td>{fmtDate(r.end_date)}</td></tr>
          <tr><td className="font-semibold bg-gray-50">סה״כ</td><td>{fmtDays(Number(r.days))}</td></tr>
          <tr><td className="font-semibold bg-gray-50">הערות</td><td className="whitespace-pre-line">{r.notes || "—"}</td></tr>
          <tr><td className="font-semibold bg-gray-50">תאריך הגשה</td><td>{fmtDateTime(r.created_at)}</td></tr>
        </tbody>
      </table>
      <div className="grid grid-cols-3 gap-6">
        <Sig label="העובד/ת" who={name.get(r.employee_id)} sig={r.employee_signature} at={r.created_at} />
        {r.manager_id
          ? <Sig label={r.approval_mode === "single" ? "מאשר/ת התחנה" : "מנהל/ת ישיר/ה"} who={name.get(r.manager_id)} sig={r.manager_signature} at={r.manager_decided_at} />
          : <div />}
        {r.ceo_signature ? <Sig label="מנכ״ל" who={r.ceo_id ? name.get(r.ceo_id) : ""} sig={r.ceo_signature} at={r.ceo_decided_at} /> : <div />}
      </div>
    </div>
  );
}
