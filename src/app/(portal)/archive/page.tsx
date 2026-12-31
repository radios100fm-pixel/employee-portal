import Link from "next/link";
import { redirect } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import { fmtDate } from "@/lib/dayoff";
import { financeGroups } from "@/lib/finance-access";
import { HOURS_STATUS, addMonths, fmtDecimal, fmtMinutes, isMonth, monthLabel } from "@/lib/hours";
import { isPrintable, monthHours } from "@/lib/hours-flow";
import { signedFileUrls } from "@/lib/print";
import { monthBounds } from "@/lib/report";
import { requireProfile } from "@/lib/session";
import { ilToday } from "@/lib/shifts";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DayoffRequest, FinanceDocument, Profile, Station } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Keeps "100FM · 8:30" in right-to-left order: a direction mark after the Latin letters. */
const DOT = " \u200f· ";
const range = (a: string, b: string | null) => (b && b !== a ? `${fmtDate(a)} – ${fmtDate(b)}` : fmtDate(a));

/** Finance only: everything that was emailed for a month, by month, ready to print. */
export default async function Archive({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const me = await requireProfile();
  if (!me.is_finance) redirect("/");
  const sp = await searchParams;
  const current = ilToday().slice(0, 7);
  const month = isMonth(sp.month) ? sp.month : current;
  const admin = createAdminClient();
  const groups = await financeGroups(admin, me);
  const sections = await Promise.all(groups.map((g) => loadMonth(admin, month, g)));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold">ארכיון להדפסה</h1>
        <p className="text-sm text-gray-500">כל הטפסים שהגיעו להנהלת החשבונות, לפי חודש. הדף הזה פתוח רק להנהלת החשבונות.</p>
      </div>
      <nav aria-label="בחירת חודש" className="card flex flex-wrap items-center justify-between gap-2 p-2">
        <Link href={`/archive?month=${addMonths(month, -1)}`} prefetch={false} className="btn-secondary">→ {monthLabel(addMonths(month, -1))}</Link>
        <form className="order-last sm:order-none w-full sm:w-auto flex items-center gap-2">
          <input type="month" name="month" defaultValue={month} key={month} aria-label="חודש" className="input" />
          <button className="btn-secondary">הצגה</button>
        </form>
        <Link href={`/archive?month=${addMonths(month, 1)}`} prefetch={false} className="btn-secondary">{monthLabel(addMonths(month, 1))} ←</Link>
      </nav>

      {sections.map(({ group, title, dayoffs, docs, forms101, hours, name, station, urls }) => {
        const files = hours.items.filter(isPrintable);
        const q = `month=${month}&group=${group}`;
        const docItem = (d: FinanceDocument, detail: string) => ({
          id: d.id, name: name(d.employee_id), detail: `${station(d.station_id)}${DOT}${detail}`, href: `/finance/${d.id}/print`,
          files: d.files.map((f) => ({ name: f.name, url: urls.get(f.path) })),
        });
        return (
          <div key={group} className="space-y-4">
            <h2 className="text-xl font-extrabold">{title} · {monthLabel(month)}</h2>
            <Box title="ימי חופש" icon="dayoff" empty="אין ימי חופש מאושרים בחודש הזה"
              printAll={`/reports/print?${q}&kind=dayoff&from=archive`} excel={`/reports/csv?${q}&kind=dayoff`}
              items={dayoffs.map((r) => ({
                id: r.id, name: name(r.employee_id), href: `/dayoff/${r.id}/print`,
                detail: `${station(r.station_id)}${DOT}${range(r.start_date, r.end_date)}${r.half_day ? `${DOT}חצי יום` : ""}`,
              }))} />
            <Box title="ימי מחלה ומילואים" icon="finance" empty="אין אישורי מחלה או מילואים בחודש הזה"
              printAll={`/reports/print?${q}&kind=sick&from=archive`} excel={`/reports/csv?${q}&kind=sick`}
              items={docs.map((d) => docItem(d, `${d.doc_type === "sick" ? "מחלה" : "מילואים"}${DOT}${range(d.start_date!, d.end_date)}`))} />
            <Box title="דוחות שעות" icon="clock" empty="אין דוחות שעות בחודש הזה" printAll={`/archive/hours-pdf?${q}`}
              note={hours.missing.length ? `לא הגישו דוח: ${hours.missing.join(", ")}` : undefined}
              items={files.map(({ report: r, employee, station: st }) => ({
                id: r.id, name: employee, href: `/hours/${r.id}/pdf`,
                detail: `${st}${DOT}${fmtMinutes(r.total_minutes)} שעות (${fmtDecimal(r.total_minutes)})`,
                badge: r.status === "pending" ? HOURS_STATUS.pending : undefined,
              }))} />
            {forms101.length > 0 && (
              <Box title="טפסי 101 שהתקבלו החודש" icon="finance" empty=""
                items={forms101.map((d) => docItem(d, `התקבל ${fmtDate(d.created_at.slice(0, 10))}`))} />
            )}
          </div>
        );
      })}
    </div>
  );
}

async function loadMonth(admin: ReturnType<typeof createAdminClient>, month: string, group: string) {
  const { first, last } = monthBounds(month);
  const { data: stations } = await admin.from("stations").select("*").eq("finance_group", group).order("sort");
  const st = (stations ?? []) as Station[];
  const ids = st.map((s) => s.id);
  const [{ data: offs }, { data: docs }, { data: forms }, { data: people }, hours] = await Promise.all([
    admin.from("dayoff_requests").select("*").in("station_id", ids).eq("status", "approved").lte("start_date", last).gte("end_date", first),
    admin.from("finance_documents").select("*").in("station_id", ids).in("doc_type", ["sick", "reserve"]).not("start_date", "is", null).lte("start_date", last),
    admin.from("finance_documents").select("*").in("station_id", ids).eq("doc_type", "form101")
      .gte("created_at", `${first}T00:00:00Z`).lt("created_at", `${addMonths(month, 1)}-01T00:00:00Z`),
    admin.from("profiles").select("id, full_name"),
    monthHours(admin, month, group),
  ]);
  const names = new Map(((people ?? []) as Pick<Profile, "id" | "full_name">[]).map((p) => [p.id, p.full_name]));
  const name = (id: string) => names.get(id) ?? "";
  const byName = <T extends { employee_id: string }>(list: T[]) => list.sort((a, b) => name(a.employee_id).localeCompare(name(b.employee_id), "he"));
  const absences = byName(((docs ?? []) as FinanceDocument[]).filter((d) => (d.end_date ?? d.start_date!) >= first));
  const forms101 = byName((forms ?? []) as FinanceDocument[]);
  return {
    group, title: st.map((s) => s.name).join(" + "), dayoffs: byName((offs ?? []) as DayoffRequest[]), docs: absences, forms101, hours, name,
    station: (id: string) => st.find((s) => s.id === id)?.name ?? "",
    urls: await signedFileUrls(admin, [...absences, ...forms101]),
  };
}

type Item = {
  id: string; name: string; detail: string; href: string;
  files?: { name: string; url?: string }[]; badge?: { label: string; cls: string };
};

function Box({ title, icon, items, empty, printAll, excel, note }: {
  title: string; icon: IconName; items: Item[]; empty: string; printAll?: string; excel?: string; note?: string;
}) {
  return (
    <section className="card p-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-gray-100">
        <h3 className="flex items-center gap-2 font-bold text-lg"><Icon name={icon} /> {title} ({items.length})</h3>
        {items.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {excel && <a href={excel} className="btn-secondary">Excel</a>}
            {printAll && <a href={printAll} target="_blank" className="btn-primary">הדפסת הכל</a>}
          </div>
        )}
      </div>
      {items.length === 0 && <p className="p-5 text-center text-gray-500">{empty}</p>}
      <ul className="divide-y divide-gray-100">
        {items.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
            <div>
              <div className="font-semibold">
                {x.name} {x.badge && <span className={`text-xs font-semibold rounded-full px-2.5 py-1 ${x.badge.cls}`}>{x.badge.label}</span>}
              </div>
              <div className="text-sm text-gray-500">{x.detail}</div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {x.files?.map((f, i) => f.url && (
                <a key={i} href={f.url} target="_blank" rel="noreferrer" title={f.name} className="text-gray-600 hover:underline max-w-44 truncate" dir="auto">{f.name}</a>
              ))}
              <a href={x.href} target="_blank" className="font-semibold text-rose-700 hover:underline whitespace-nowrap">הדפסה</a>
            </div>
          </li>
        ))}
      </ul>
      {note && <p className="border-t border-gray-100 px-4 py-3 text-sm text-gray-500">{note}</p>}
    </section>
  );
}
