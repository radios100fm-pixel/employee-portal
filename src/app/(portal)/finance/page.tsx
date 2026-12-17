import Link from "next/link";
import Icon from "@/components/Icon";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { stationLogo } from "@/lib/logos";
import { DOC_TYPES } from "@/lib/finance";
import { fmtDateTime } from "@/lib/dayoff";
import type { FinanceDocument, Station } from "@/lib/types";
import FinanceForm from "./FinanceForm";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const me = await requireProfile();
  const supabase = await createClient();
  const [{ data: stations }, { data: recips }, { data: mine }] = await Promise.all([
    supabase.from("stations").select("*").order("sort"),
    supabase.from("finance_recipients").select("*"),
    supabase.from("finance_documents").select("*").eq("employee_id", me.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const st = ((stations ?? []) as Station[]).map((s) => ({ ...s, logo: stationLogo(s.id) }));
  const recipients: Record<string, string[]> = {};
  for (const r of recips ?? []) (recipients[r.finance_group] ??= []).push(r.email);
  const stationName = new Map(st.map((s) => [s.id, s.name]));

  return (
    <div className="flex flex-wrap gap-5 items-start">
      <section className="card flex-[1_1_420px] max-w-2xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="h-10 w-10 rounded-xl bg-green-100 text-green-700 flex items-center justify-center"><Icon name="finance" /></span>
          <h1 className="text-2xl font-extrabold">שליחת מסמכים לכספים</h1>
        </div>
        <FinanceForm userId={me.id} stations={st} myStation={me.station_id} recipients={recipients} />
      </section>
      <section className="flex-[1_1_320px] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">מה ששלחתי</h2>
          {(me.is_finance || me.is_admin) && <Link href="/finance/all" className="text-sm font-semibold text-rose-700 hover:underline">כל המסמכים ←</Link>}
        </div>
        {((mine ?? []) as FinanceDocument[]).map((d) => (
          <div key={d.id} className="card p-4">
            <div className="flex justify-between gap-2">
              <span className="font-bold">{DOC_TYPES[d.doc_type].label}</span>
              <span className="text-xs text-gray-500">{fmtDateTime(d.created_at)}</span>
            </div>
            <div className="text-sm text-gray-500 mt-1">{stationName.get(d.station_id)} · {d.files.length} קבצים</div>
          </div>
        ))}
        {(!mine || mine.length === 0) && <div className="card text-center text-gray-500">עדיין לא שלחת מסמכים.</div>}
      </section>
    </div>
  );
}
