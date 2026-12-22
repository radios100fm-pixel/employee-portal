"use client";

import { useActionState } from "react";
import Link from "next/link";
import { hasRealEmail, type Profile, type Station } from "@/lib/types";
import type { FormState } from "./actions";
import DateInput from "@/components/DateInput";

type Props = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  stations: Station[];
  people: Pick<Profile, "id" | "full_name" | "station_id">[];
  employee?: Profile;
};

export default function EmployeeForm({ action, stations, people, employee: e }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="card space-y-5 max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium">שם מלא</span>
          <input name="full_name" required defaultValue={e?.full_name} className="input mt-1" />
        </label>
        <label className="block">
          <span className="text-sm font-medium">מייל (לכניסה לקונסולה)</span>
          <input name="email" type="email" required dir="ltr" defaultValue={e && hasRealEmail(e.email) ? e.email : ""}
            placeholder={e && !hasRealEmail(e.email) ? "חסר מייל, יש להוסיף" : undefined} className="input mt-1" />
        </label>
        <label className="block">
          <span className="text-sm font-medium">טלפון</span>
          <input name="phone" dir="ltr" defaultValue={e?.phone ?? ""} className="input mt-1" />
        </label>
        <label className="block">
          <span className="text-sm font-medium">תאריך לידה</span>
          <DateInput name="birthday" defaultValue={e?.birthday ?? ""} className="input mt-1" />
        </label>
        <label className="block">
          <span className="text-sm font-medium">תחנה</span>
          <select name="station_id" required defaultValue={e?.station_id ?? ""} className="input mt-1">
            <option value="" disabled>בחרו תחנה</option>
            {stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="text-sm font-medium">מנהל/ת ישיר/ה (מאשר/ת ראשון/ה, וגם את דוח השעות)</span>
          <select name="manager_id" defaultValue={e?.manager_id ?? ""} className="input mt-1">
            <option value="">ללא</option>
            {people.filter((p) => p.id !== e?.id).map((p) => (
              <option key={p.id} value={p.id}>{p.full_name}</option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium mb-1">תפקיד והרשאות</legend>
        <Check name="is_senior" label="הנהלה בכירה (בקשות חופשה עוברות ישר למנכ״ל)" checked={e?.is_senior} />
        <Check name="is_ceo" label="מנכ״ל (אישור סופי לכל בקשות החופשה)" checked={e?.is_ceo} />
        <Check name="is_finance" label="כספים (צפייה בבקשות החופשה ובמסמכים)" checked={e?.is_finance} />
        <Check name="is_hourly" label="שכר שעתי (מציג לעובד/ת את דוח השעות החודשי)" checked={e?.is_hourly} />
        <Check name="is_admin" label="מנהל מערכת (ניהול עובדים והודעות)" checked={e?.is_admin} />
        {e && <Check name="active" label="פעיל (ביטול הסימון חוסם כניסה)" checked={e.active} />}
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium mb-1">עריכת לוח שידורים</legend>
        <div className="flex flex-wrap gap-4">
          {stations.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="schedule_editor_stations" value={s.id}
                defaultChecked={e?.schedule_editor_stations.includes(s.id)} />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>

      {e && <input type="hidden" name="active_present" value="1" />}
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <div className="flex gap-3">
        <button disabled={pending} className="btn-primary">{pending ? "שומר..." : "שמירה"}</button>
        <Link href="/admin/employees" className="btn-secondary">ביטול</Link>
      </div>
    </form>
  );
}

function Check({ name, label, checked }: { name: string; label: string; checked?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={checked} />
      {label}
    </label>
  );
}
