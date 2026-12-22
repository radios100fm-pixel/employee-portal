import Link from "next/link";
import { requireAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hasRealEmail, type Profile, type Station } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<{ station?: string }> }) {
  await requireAdmin();
  const { station } = await searchParams;
  const supabase = await createClient();
  const [{ data: stations }, { data: people }] = await Promise.all([
    supabase.from("stations").select("*").order("sort"),
    supabase.from("profiles").select("*").order("full_name"),
  ]);
  const all = (people ?? []) as Profile[];
  const byId = new Map(all.map((p) => [p.id, p]));
  const stationName = new Map(((stations ?? []) as Station[]).map((s) => [s.id, s.name]));
  const list = station ? all.filter((p) => p.station_id === station) : all;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">עובדים ({list.length})</h1>
        <Link href="/admin/employees/new" className="btn-primary">הוספת עובד</Link>
      </div>
      <div className="flex gap-2 text-sm">
        <Link href="/admin/employees" className={`rounded-full px-3 py-1 border ${!station ? "bg-slate-900 text-white" : "bg-white"}`}>הכל</Link>
        {((stations ?? []) as Station[]).map((s) => (
          <Link key={s.id} href={`/admin/employees?station=${s.id}`}
            className={`rounded-full px-3 py-1 border ${station === s.id ? "bg-slate-900 text-white" : "bg-white"}`}>
            {s.name}
          </Link>
        ))}
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-right">
            <tr>
              <th className="p-3 font-medium">שם</th>
              <th className="p-3 font-medium">תחנה</th>
              <th className="p-3 font-medium">מנהל/ת ישיר/ה</th>
              <th className="p-3 font-medium">תפקיד</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} className={`border-t border-slate-100 ${p.active ? "" : "opacity-50"}`}>
                <td className="p-3">
                  <div className="font-medium">{p.full_name}</div>
                  {hasRealEmail(p.email)
                    ? <div className="text-slate-500" dir="ltr" style={{ textAlign: "right" }}>{p.email}</div>
                    : <div className="text-amber-700 font-medium">חסר מייל, עדיין לא יכול להיכנס</div>}
                </td>
                <td className="p-3">{stationName.get(p.station_id)}</td>
                <td className="p-3">{p.manager_id ? byId.get(p.manager_id)?.full_name : "—"}</td>
                <td className="p-3 space-x-1 space-x-reverse">
                  {p.is_ceo && <Tag>מנכ״ל</Tag>}
                  {p.is_senior && <Tag>הנהלה בכירה</Tag>}
                  {p.is_finance && <Tag>כספים</Tag>}
                  {p.is_hourly && <Tag>שעתי</Tag>}
                  {p.is_admin && <Tag>מנהל מערכת</Tag>}
                  {p.schedule_editor_stations.length > 0 && <Tag>עורך לוח</Tag>}
                  {!p.active && <Tag>לא פעיל</Tag>}
                </td>
                <td className="p-3 text-left">
                  <Link href={`/admin/employees/${p.id}`} prefetch={false} className="text-rose-600 hover:underline">עריכה</Link>
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr><td colSpan={5} className="p-6 text-center text-slate-500">אין עובדים עדיין</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs">{children}</span>;
}
