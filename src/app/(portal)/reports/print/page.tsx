import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { financeGroups } from "@/lib/finance-access";
import { hebrewMonth, isAbsenceKind, monthBounds } from "@/lib/report";
import { loadPrintCtx, signedFileUrls } from "@/lib/print";
import { DayoffSheet, FinanceDocSheet } from "@/components/print/sheets";
import PrintBar from "@/components/print/PrintBar";
import type { DayoffRequest, FinanceDocument, Station } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Every approved day off and / or every sick or reserve-duty document in a month, one A4 page each, for the personal files. */
export default async function PrintMonth({ searchParams }: { searchParams: Promise<{ month?: string; group?: string; kind?: string; from?: string }> }) {
  const me = await requireProfile();
  if (!(me.is_finance || me.is_admin)) redirect("/");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : new Date().toISOString().slice(0, 7);
  const { first, last } = monthBounds(month);

  const admin = createAdminClient();
  // Finance people print only the stations they handle.
  const mine = me.is_admin ? null : await financeGroups(admin, me);
  if (sp.group && mine && !mine.includes(sp.group)) redirect("/archive");
  let sq = admin.from("stations").select("*");
  if (sp.group) sq = sq.eq("finance_group", sp.group);
  else if (mine) sq = sq.in("finance_group", mine);
  const { data: stations } = await sq;
  const ids = ((stations ?? []) as Station[]).map((s) => s.id);

  const [{ data: offs }, { data: docs }] = await Promise.all([
    admin.from("dayoff_requests").select("*").in("station_id", ids).eq("status", "approved").lte("start_date", last).gte("end_date", first),
    admin.from("finance_documents").select("*").in("station_id", ids).in("doc_type", ["sick", "reserve"]).not("start_date", "is", null).lte("start_date", last),
  ]);
  const kind = isAbsenceKind(sp.kind) ? sp.kind : null;
  const dayoffs = kind === "sick" ? [] : ((offs ?? []) as DayoffRequest[]);
  const findocs = kind === "dayoff" ? [] : ((docs ?? []) as FinanceDocument[]).filter((d) => (d.end_date ?? d.start_date!) >= first);

  const [ctx, urls] = await Promise.all([
    loadPrintCtx(admin, [...dayoffs.flatMap((r) => [r.employee_id, r.manager_id ?? "", r.ceo_id ?? ""]), ...findocs.map((d) => d.employee_id)]),
    signedFileUrls(admin, findocs),
  ]);

  // Sort by employee, then by date, so pages come out ready to file.
  const items = [
    ...dayoffs.map((r) => ({ key: `d${r.id}`, emp: r.employee_id, date: r.start_date, el: <DayoffSheet key={`d${r.id}`} r={r} ctx={ctx} /> })),
    ...findocs.map((d) => ({ key: `f${d.id}`, emp: d.employee_id, date: d.start_date!, el: <FinanceDocSheet key={`f${d.id}`} d={d} ctx={ctx} urls={urls} /> })),
  ].sort((a, b) => (ctx.names.get(a.emp) ?? "").localeCompare(ctx.names.get(b.emp) ?? "", "he") || a.date.localeCompare(b.date));

  return (
    <div>
      <PrintBar back={sp.from === "archive" ? `/archive?month=${month}` : `/reports?month=${month}`} count={items.length} />
      {items.length === 0
        ? <p className="card p-6 text-center text-gray-500">אין טפסים להדפסה ב{hebrewMonth(month)}</p>
        : <div className="space-y-6 print:space-y-0">{items.map((i) => i.el)}</div>}
    </div>
  );
}
