import Link from "next/link";
import Icon from "@/components/Icon";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { STATUS, fmtDays, fmtRange } from "@/lib/dayoff";
import type { DayoffRequest, Profile, Station } from "@/lib/types";
import DayoffForm from "./DayoffForm";
import { decideDayoff } from "./actions";

export const dynamic = "force-dynamic";

export default async function DayoffPage() {
  const me = await requireProfile();
  const supabase = await createClient();

  const pendingFilter = me.is_ceo
    ? supabase.from("dayoff_requests").select("*").eq("status", "pending_ceo").order("start_date")
    : supabase.from("dayoff_requests").select("*").eq("status", "pending_manager").eq("manager_id", me.id).order("start_date");

  const [{ data: mine }, { data: pending }, { data: people }, { data: stations }] = await Promise.all([
    supabase.from("dayoff_requests").select("*").eq("employee_id", me.id).order("created_at", { ascending: false }).limit(20),
    pendingFilter,
    supabase.from("profiles").select("id, full_name, is_ceo"),
    supabase.from("stations").select("*"),
  ]);
  const name = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p.full_name]));
  const stationName = new Map(((stations ?? []) as Station[]).map((s) => [s.id, s.name]));
  const toApprove = (pending ?? []) as DayoffRequest[];
  const ceoName = ((people ?? []) as Profile[]).find((p) => p.is_ceo)?.full_name ?? "המנכ״ל";

  const myStation = ((stations ?? []) as Station[]).find((s) => s.id === me.station_id);
  const route = me.is_ceo
    ? "כמנכ״ל, הבקשה מאושרת אוטומטית."
    : myStation?.approval_mode === "none"
      ? "לא נדרש אישור. החופשה נרשמת ונשלחת להנהלת החשבונות."
      : myStation?.approval_mode === "single"
        ? `יעבור לאישור: ${(myStation.approver_id && myStation.approver_id !== me.id && name.get(myStation.approver_id)) || ceoName}`
        : me.is_senior || !me.manager_id
          ? `יעבור לאישור: ${ceoName}`
          : `יעבור לאישור: ${name.get(me.manager_id) ?? "המנהל/ת הישיר/ה"} ← ${ceoName}`;

  const seeAll = me.is_ceo || me.is_finance || me.is_admin;

  return (
    <div className="space-y-6">
      {toApprove.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-extrabold">ממתין לאישורך ({toApprove.length})</h2>
          {toApprove.map((r) => (
            <div key={r.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <Link href={`/dayoff/${r.id}`} className="flex items-center gap-3">
                <span className="h-11 w-11 rounded-full bg-indigo-100 text-indigo-800 font-bold flex items-center justify-center">
                  {(name.get(r.employee_id) ?? "?").split(" ").map((w) => w[0]).join("").slice(0, 2)}
                </span>
                <span>
                  <span className="block font-bold">
                    {name.get(r.employee_id)} <span className="font-normal text-gray-500">· {stationName.get(r.station_id)}</span>
                  </span>
                  <span className="block text-sm text-gray-600">
                    {fmtRange(r)} · {fmtDays(Number(r.days))}
                    {r.status === "pending_ceo" && r.manager_id && " · אושר ע״י המנהל/ת"}
                    {r.is_senior && " · הנהלה בכירה"}
                  </span>
                </span>
              </Link>
              <div className="flex gap-2">
                {me.signature ? (
                  <form action={decideDayoff}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <input type="hidden" name="back" value="list" />
                    <button className="flex items-center gap-1.5 rounded-2xl bg-green-600 hover:bg-green-700 text-white font-bold px-5 min-h-12">
                      <Icon name="check" className="h-[18px] w-[18px]" /> אישור
                    </button>
                  </form>
                ) : (
                  <Link href={`/dayoff/${r.id}`} className="flex items-center rounded-2xl bg-green-600 text-white font-bold px-5 min-h-12">
                    חתימה ואישור
                  </Link>
                )}
                <Link href={`/dayoff/${r.id}?reject=1`} className="flex items-center rounded-2xl border border-gray-300 bg-white px-4 min-h-12 text-gray-700">
                  דחייה
                </Link>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="flex flex-wrap gap-5 items-start">
        <section className="card flex-[1_1_380px] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="h-10 w-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center"><Icon name="dayoff" /></span>
            <h1 className="text-2xl font-extrabold">בקשת חופשה</h1>
          </div>
          <DayoffForm savedSignature={me.signature} route={route} />
        </section>

        <section className="flex-[1_1_420px] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">הבקשות שלי</h2>
            {seeAll && <Link href="/dayoff/all" className="text-sm font-semibold text-rose-700 hover:underline">כל הבקשות ←</Link>}
          </div>
          {((mine ?? []) as DayoffRequest[]).map((r) => (
            <Link key={r.id} href={`/dayoff/${r.id}`} className="card block p-4 hover:border-rose-300 transition">
              <div className="flex justify-between items-center gap-2">
                <span className="font-bold">{fmtRange(r)}</span>
                <span className={`text-xs font-semibold rounded-full px-2.5 py-1 ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
              </div>
              <div className="text-sm text-gray-500 mt-1">{fmtDays(Number(r.days))}</div>
            </Link>
          ))}
          {(!mine || mine.length === 0) && <div className="card text-center text-gray-500">עדיין לא הגשת בקשות.</div>}
        </section>
      </div>
    </div>
  );
}
