import { requireAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { Announcement, Station } from "@/lib/types";
import { createAnnouncement, deleteAnnouncement } from "./actions";
import DateInput from "@/components/DateInput";

export const dynamic = "force-dynamic";

export default async function AnnouncementsPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [{ data: stations }, { data: items }] = await Promise.all([
    supabase.from("stations").select("*").order("sort"),
    supabase.from("announcements").select("*").order("created_at", { ascending: false }),
  ]);
  const st = (stations ?? []) as Station[];
  const name = new Map(st.map((s) => [s.id, s.name]));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">הודעות בעמוד הבית</h1>
      <p className="text-sm text-slate-500">כל עובד רואה את 2 ההודעות האחרונות שמיועדות לתחנה שלו או לכולם.</p>

      <form action={createAnnouncement} className="card space-y-4 max-w-2xl">
        <label className="block">
          <span className="text-sm font-medium">כותרת</span>
          <input name="title" required className="input mt-1" placeholder="למשל: טיול חברה ב-12 בינואר" />
        </label>
        <label className="block">
          <span className="text-sm font-medium">פרטים</span>
          <textarea name="body" rows={3} className="input mt-1" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">למי</span>
            <select name="station_id" className="input mt-1" defaultValue="">
              <option value="">כל התחנות</option>
              {st.map((s) => <option key={s.id} value={s.id}>{s.name} בלבד</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium">מוצג עד (לא חובה)</span>
            <DateInput name="expires_on" className="input mt-1" />
          </label>
        </div>
        <button className="btn-primary">פרסום</button>
      </form>

      <div className="space-y-3">
        {((items ?? []) as Announcement[]).map((a) => {
          const expired = a.expires_on && a.expires_on < today;
          return (
            <div key={a.id} className={`card flex justify-between gap-4 ${expired ? "opacity-50" : ""}`}>
              <div>
                <div className="font-semibold">{a.title}</div>
                {a.body && <p className="text-sm text-slate-600 whitespace-pre-line">{a.body}</p>}
                <div className="text-xs text-slate-500 mt-2">
                  {a.station_id ? name.get(a.station_id) : "כל התחנות"}
                  {a.expires_on && ` · עד ${a.expires_on.split("-").reverse().join("/")}`}
                  {expired && " · פג תוקף"}
                </div>
              </div>
              <form action={deleteAnnouncement}>
                <input type="hidden" name="id" value={a.id} />
                <button className="text-sm text-red-600 hover:underline">מחיקה</button>
              </form>
            </div>
          );
        })}
      </div>
    </div>
  );
}
