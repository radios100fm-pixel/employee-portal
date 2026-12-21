import { requireAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl } from "@/lib/email";
import { stationLogo } from "@/lib/logos";
import type { Profile, Station } from "@/lib/types";
import { addRecipient, removeRecipient, saveApprovalRule, setScheduleEditor } from "./actions";

export const dynamic = "force-dynamic";

const MODES = [
  { id: "chain", label: "מנהל/ת ישיר/ה ← מנכ״ל (הנהלה בכירה ישר למנכ״ל)" },
  { id: "single", label: "מאשר/ת אחד/ת לכל התחנה" },
  { id: "none", label: "ללא אישור, נשלח ישר להנהלת החשבונות" },
];

export default async function StationsAdmin() {
  await requireAdmin();
  const supabase = await createClient();
  const [{ data: stations }, { data: people }, { data: recips }] = await Promise.all([
    supabase.from("stations").select("*").order("sort"),
    supabase.from("profiles").select("*").eq("active", true).order("full_name"),
    supabase.from("finance_recipients").select("*").order("email"),
  ]);
  const { data: feed } = await createAdminClient().from("app_settings").select("value").eq("key", "ceo_calendar_token").maybeSingle();
  const feedUrl = feed?.value ? appUrl(`/api/calendar/${feed.value}`) : null;
  const st = (stations ?? []) as Station[];
  const all = (people ?? []) as Profile[];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">ניהול תחנות</h1>
      {st.map((s) => {
        const logo = stationLogo(s.id);
        const editors = all.filter((p) => p.schedule_editor_stations.includes(s.id));
        const notEditors = all.filter((p) => !p.schedule_editor_stations.includes(s.id));
        const finance = (recips ?? []).filter((r) => r.finance_group === s.finance_group);
        return (
          <section key={s.id} className="card p-6 space-y-6">
            <h2 className="flex items-center gap-2.5 text-xl font-bold">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logo && <img src={logo} alt="" className="h-9 w-9 object-contain" />}
              {s.name}
            </h2>

            <form action={saveApprovalRule} className="space-y-3">
              <input type="hidden" name="station_id" value={s.id} />
              <div className="text-sm font-semibold">אישור בקשות חופשה</div>
              {MODES.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-[15px]">
                  <input type="radio" name="approval_mode" value={m.id} defaultChecked={s.approval_mode === m.id} className="accent-rose-600" />
                  {m.label}
                </label>
              ))}
              <label className="block text-sm max-w-sm">מאשר/ת התחנה (במצב &quot;מאשר/ת אחד/ת&quot;)
                <select name="approver_id" defaultValue={s.approver_id ?? ""} className="input mt-1">
                  <option value="">לא נבחר</option>
                  {all.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select>
              </label>
              <button className="btn-secondary">שמירת כלל האישור</button>
            </form>

            <div className="space-y-2">
              <div className="text-sm font-semibold">מי יכול/ה לערוך את לוח השידורים</div>
              <div className="flex flex-wrap gap-2">
                {editors.map((p) => (
                  <form key={p.id} action={setScheduleEditor} className="flex items-center gap-1.5 rounded-full bg-indigo-50 text-indigo-800 ps-3 pe-1 py-1 text-sm">
                    <input type="hidden" name="station_id" value={s.id} />
                    <input type="hidden" name="user_id" value={p.id} />
                    <input type="hidden" name="grant" value="0" />
                    {p.full_name}
                    <button aria-label={`הסרת ${p.full_name}`} className="h-6 w-6 rounded-full hover:bg-indigo-100">×</button>
                  </form>
                ))}
                {editors.length === 0 && <span className="text-sm text-gray-500">רק מנהלי מערכת</span>}
              </div>
              <form action={setScheduleEditor} className="flex flex-wrap gap-2 items-center">
                <input type="hidden" name="station_id" value={s.id} />
                <input type="hidden" name="grant" value="1" />
                <select name="user_id" defaultValue="" className="input max-w-xs">
                  <option value="" disabled>בחירת עובד/ת</option>
                  {notEditors.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select>
                <button className="btn-secondary">מתן הרשאה</button>
              </form>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-semibold">הנהלת חשבונות (מקבלים מסמכים ודוח חודשי)</div>
              <div className="flex flex-wrap gap-2">
                {finance.map((r) => (
                  <form key={r.email} action={removeRecipient} className="flex items-center gap-1.5 rounded-full bg-green-50 text-green-800 ps-3 pe-1 py-1 text-sm" dir="ltr">
                    <input type="hidden" name="finance_group" value={s.finance_group} />
                    <input type="hidden" name="email" value={r.email} />
                    {r.email}
                    <button aria-label={`הסרת ${r.email}`} className="h-6 w-6 rounded-full hover:bg-green-100">×</button>
                  </form>
                ))}
              </div>
              <form action={addRecipient} className="flex flex-wrap gap-2">
                <input type="hidden" name="finance_group" value={s.finance_group} />
                <input type="email" name="email" required dir="ltr" placeholder="name@100fm.co.il" className="input max-w-xs" />
                <button className="btn-secondary">הוספה</button>
              </form>
              {s.finance_group === "91_891" && <p className="text-xs text-gray-500">משותף ל-91FM ול-89.1FM.</p>}
            </div>
          </section>
        );
      })}

      {feedUrl && (
        <section className="card p-6 space-y-3">
          <h2 className="text-xl font-bold">יומן המנכ״ל</h2>
          <p className="text-[15px] text-gray-700">
            חופשות מאושרות של הנהלה בכירה מופיעות ביומן הזה. מוסיפים אותו פעם אחת ביומן גוגל של המנכ״ל:
            בגוגל קלנדר במחשב ← &quot;יומנים אחרים&quot; ← + ← &quot;מכתובת URL&quot; ← מדביקים את הקישור ← &quot;הוספת יומן&quot;.
            גוגל מרענן אותו כמה פעמים ביום.
          </p>
          <input readOnly value={feedUrl} dir="ltr" className="input font-mono text-sm" aria-label="קישור ליומן" />
          <p className="text-xs text-gray-500">הקישור פרטי. לא לשתף אותו מעבר למנכ״ל.</p>
        </section>
      )}
    </div>
  );
}
