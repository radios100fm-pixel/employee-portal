import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { loadPrintCtx, signedFileUrls } from "@/lib/print";
import { FinanceDocSheet } from "@/components/print/sheets";
import PrintBar from "@/components/print/PrintBar";
import type { FinanceDocument } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PrintFinanceDoc({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireProfile();
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("finance_documents").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const d = data as FinanceDocument;
  const [ctx, urls] = await Promise.all([loadPrintCtx(supabase, [d.employee_id]), signedFileUrls(supabase, [d])]);
  return (
    <div>
      <PrintBar back={me.is_finance || me.is_admin ? "/finance/all" : "/finance"} />
      <FinanceDocSheet d={d} ctx={ctx} urls={urls} />
    </div>
  );
}
