import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { loadPrintCtx } from "@/lib/print";
import { DayoffSheet } from "@/components/print/sheets";
import PrintBar from "@/components/print/PrintBar";
import type { DayoffRequest } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PrintDayoff({ params }: { params: Promise<{ id: string }> }) {
  await requireProfile();
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("dayoff_requests").select("*").eq("id", id).maybeSingle();
  if (!data || data.status !== "approved") notFound();
  const r = data as DayoffRequest;
  const ctx = await loadPrintCtx(supabase, [r.employee_id, r.manager_id ?? "", r.ceo_id ?? ""]);
  return (
    <div>
      <PrintBar back={`/dayoff/${r.id}`} />
      <DayoffSheet r={r} ctx={ctx} />
    </div>
  );
}
