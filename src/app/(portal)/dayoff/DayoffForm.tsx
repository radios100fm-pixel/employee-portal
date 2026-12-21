"use client";

import { useActionState, useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import { countDays, fmtDays } from "@/lib/dayoff";
import { submitDayoff, type DayoffFormState } from "./actions";
import DateInput from "@/components/DateInput";

export default function DayoffForm({ savedSignature, route }: { savedSignature: string | null; route: string }) {
  const [state, action, pending] = useActionState<DayoffFormState, FormData>(submitDayoff, {});
  const today = new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [half, setHalf] = useState(false);
  const days = start && (half || (end && end >= start)) ? countDays(start, half ? start : end, half) : null;

  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-semibold">
          מתאריך
          <DateInput name="start_date" required min={today} value={start}
            onChange={(e) => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value); }}
            className="input mt-1.5 bg-gray-50" />
        </label>
        <label className={`text-sm font-semibold ${half ? "opacity-40" : ""}`}>
          עד תאריך
          <DateInput name="end_date" required={!half} disabled={half} min={start || today} value={half ? start : end}
            onChange={(e) => setEnd(e.target.value)} className="input mt-1.5 bg-gray-50" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-[15px]">
        <input type="checkbox" name="half_day" checked={half} onChange={(e) => setHalf(e.target.checked)} className="h-[18px] w-[18px] accent-rose-600" />
        חצי יום
      </label>
      <label className="block text-sm font-semibold">
        הערות (לא חובה)
        <textarea name="notes" rows={2} maxLength={500} className="input mt-1.5 bg-gray-50" />
      </label>
      <div>
        <div className="flex justify-between text-sm font-semibold mb-1.5">
          <span>חתימה</span>
          <span className="font-normal text-gray-500">נשמרת לפעם הבאה</span>
        </div>
        <SignaturePad name="signature" initial={savedSignature} />
      </div>
      <div className="rounded-xl bg-gray-50 px-3 py-2.5 text-sm text-gray-600">
        {days !== null && <b>{fmtDays(days)} · </b>}
        {route}
      </div>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button disabled={pending} className="btn-primary w-full min-h-12 text-base font-bold">
        {pending ? "שולח..." : "שליחת הבקשה"}
      </button>
    </form>
  );
}
