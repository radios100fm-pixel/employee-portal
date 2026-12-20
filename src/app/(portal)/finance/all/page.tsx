import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DOC_TYPES } from "@/lib/finance";
import { fmtDate, fmtDateTime } from "@/lib/dayoff";
import type { FinanceDocType, FinanceDocument, Profile, Station } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AllFinanceDocs({ searchParams }: { searchParams: Promise<{ station?: string; type?: string }> }) {
  const me = await requireProfile();
  if (!(me.is_finance || me.is_admin)) redirect("/finance");
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("finance_documents").select("*").order("created_at", { ascending: false }).limit(200);
  if (sp.station) q = q.eq("station_id", sp.station);
  if (sp.type && sp.type in DOC_TYPES) q = q.eq("doc_type", sp.type);
  const [{ data }, { data: people }, { data: stations }] = await Promise.all([
    q, supabase.from("profiles").select("id, full_name"), supabase.from("stations").select("*").order("sort"),
  ]);
  const docs = (data ?? []) as FinanceDocument[];
  const name = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p.full_name]));
  const st = (stations ?? []) as Station[];
  const stationName = new Map(st.map((s) => [s.id, s.name]));

  // Short-lived download links (row level security on storage lets finance/admin read).
  const paths = docs.flatMap((d) => d.files.map((f) => f.path));
  const { data: signed } = paths.length
    ? await supabase.storage.from("finance-docs").createSignedUrls(paths, 60 * 60)
    : { data: [] };
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  return (
    <div className="space-y-4">
      <Link href="/finance" className="text-sm text-gray-500 hover:underline">→ חזרה</Link>
      <h1 className="text-2xl font-extrabold">מסמכים שנשלחו לכספים</h1>
      <form className="card flex flex-wrap items-end gap-3 p-4">
        <label className="text-sm font-semibold">תחנה
          <select name="station" defaultValue={sp.station ?? ""} className="input mt-1">
            <option value="">הכל</option>
            {st.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">סוג
          <select name="type" defaultValue={sp.type ?? ""} className="input mt-1">
            <option value="">הכל</option>
            {(Object.keys(DOC_TYPES) as FinanceDocType[]).map((k) => <option key={k} value={k}>{DOC_TYPES[k].label}</option>)}
          </select>
        </label>
        <button className="btn-primary">סינון</button>
      </form>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-right">
            <tr><th className="p-3 font-medium">נשלח</th><th className="p-3 font-medium">עובד/ת</th><th className="p-3 font-medium">תחנה</th><th className="p-3 font-medium">סוג</th><th className="p-3 font-medium">תאריכים</th><th className="p-3 font-medium">קבצים</th><th className="p-3"></th></tr>
          </thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id} className="border-t border-gray-100 align-top">
                <td className="p-3 whitespace-nowrap">{fmtDateTime(d.created_at)}</td>
                <td className="p-3 font-medium">{name.get(d.employee_id)}</td>
                <td className="p-3">{stationName.get(d.station_id)}</td>
                <td className="p-3">{DOC_TYPES[d.doc_type].label}{d.notes && <div className="text-gray-500">{d.notes}</div>}</td>
                <td className="p-3 whitespace-nowrap">{d.start_date ? `${fmtDate(d.start_date)}${d.end_date && d.end_date !== d.start_date ? ` – ${fmtDate(d.end_date)}` : ""}` : "—"}</td>
                <td className="p-3 space-y-1">
                  {d.files.map((f) => (
                    <a key={f.path} href={url.get(f.path) ?? undefined} target="_blank" rel="noreferrer" className="block text-rose-700 hover:underline truncate max-w-56">{f.name}</a>
                  ))}
                </td>
                <td className="p-3"><Link href={`/finance/${d.id}/print`} target="_blank" className="text-rose-700 hover:underline whitespace-nowrap">הדפסה</Link></td>
              </tr>
            ))}
            {docs.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-gray-500">אין מסמכים</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
