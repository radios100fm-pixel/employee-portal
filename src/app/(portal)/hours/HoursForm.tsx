"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import {
  MAX_SHIFTS_PER_DAY, crossesMidnight, dayLetter, entryMinutes, fmtMinutes, isWeekend, monthDates, parseTime, totalMinutes, workDays,
  type HoursEntry,
} from "@/lib/hours";
import { saveHours, submitHours, type SubmitState } from "./actions";

type Row = HoursEntry & { key: number };
type Props = {
  month: string;
  today: string;
  initial: HoursEntry[];
  initialNotes: string;
  savedSignature: string | null;
  canSubmit: boolean; // false for a month that hasn't started
  approver: string;
};

/** Every day of the month with entry / exit times. Saves by itself a moment after each change. */
export default function HoursForm({ month, today, initial, initialNotes, savedSignature, canSubmit, approver }: Props) {
  const nextKey = useRef(1000);
  const [rows, setRows] = useState<Row[]>(() =>
    monthDates(month).flatMap((date) => {
      const mine = initial.filter((e) => e.date === date);
      return mine.length ? mine : [{ date, start: null, end: null }];
    }).map((e, key) => ({ ...e, key })));
  const [notes, setNotes] = useState(initialNotes);
  const [save, setSave] = useState<{ state: "idle" | "dirty" | "saving" | "saved" | "error"; error?: string }>({ state: "idle" });
  const [state, submit, submitting] = useActionState<SubmitState, FormData>(submitHours, {});

  const entries = rows.filter((r) => r.start || r.end).map(({ date, start, end }) => ({ date, start, end }));
  const latest = useRef({ entries, notes });
  useEffect(() => { latest.current = { entries, notes }; });
  const version = useRef(0); // changes made
  const stored = useRef(0); // changes saved
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (stored.current === version.current) return;
    const v = version.current;
    setSave({ state: "saving" });
    let error: string | undefined;
    try { error = (await saveHours(month, latest.current.entries, latest.current.notes)).error; } catch { error = "אין חיבור. השינויים עוד לא נשמרו."; }
    if (error) { setSave({ state: "error", error }); return; }
    stored.current = v;
    if (v === version.current) setSave({ state: "saved" });
  }, [month]);

  const changed = () => {
    version.current++;
    setSave({ state: "dirty" });
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  };

  // Leaving the page: save what's left, and warn if the tab is closed first.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (stored.current !== version.current) { void flush(); e.preventDefault(); } };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); void flush(); };
  }, [flush]);

  const setTime = (key: number, field: "start" | "end", value: string | null) => {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
    changed();
  };
  const addShift = (after: Row) => setRows((all) => {
    const i = all.findLastIndex((r) => r.date === after.date);
    return [...all.slice(0, i + 1), { date: after.date, start: null, end: null, key: nextKey.current++ }, ...all.slice(i + 1)];
  });
  const removeShift = (key: number) => { setRows((all) => all.filter((r) => r.key !== key)); changed(); };

  const total = totalMinutes(entries);
  const saveText = { idle: "", dirty: "שומר...", saving: "שומר...", saved: "✓ נשמר", error: save.error }[save.state];

  return (
    <form action={submit} className="space-y-5"
      onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); (e.target as HTMLElement).blur(); } }}>
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="entries" value={JSON.stringify(entries)} />

      <div>
        <div className="grid grid-cols-[4.6rem_1fr_1fr_3.2rem_2.25rem] gap-2 px-2 pb-1 text-center text-sm text-gray-500">
          <span className="text-right">תאריך</span><span>כניסה</span><span>יציאה</span><span>סה״כ</span><span />
        </div>
        <ul>
          {rows.map((r, i) => {
            const firstOfDay = rows[i - 1]?.date !== r.date;
            const shifts = rows.filter((x) => x.date === r.date).length;
            const lastOfDay = rows[i + 1]?.date !== r.date;
            const label = `${Number(r.date.slice(8))}/${r.date.slice(5, 7)}`;
            return (
              <li key={r.key} className={`grid grid-cols-[4.6rem_1fr_1fr_3.2rem_2.25rem] items-center gap-2 px-2 py-1 rounded-lg ${firstOfDay && i ? "border-t border-gray-100" : ""} ${
                r.date === today ? "bg-amber-50" : isWeekend(r.date) ? "bg-gray-50" : ""}`}>
                <span className="whitespace-nowrap text-[15px]">
                  {firstOfDay && <><span className="inline-block w-5 font-bold">{dayLetter(r.date)}</span><span className="text-gray-600">{label}</span></>}
                </span>
                <TimeInput label={`כניסה ${label}`} value={r.start} onChange={(v) => setTime(r.key, "start", v)} />
                <TimeInput label={`יציאה ${label}`} value={r.end} onChange={(v) => setTime(r.key, "end", v)} />
                <span className="text-center text-sm font-semibold leading-tight">
                  {r.start && r.end ? fmtMinutes(entryMinutes(r)) : ""}
                  {crossesMidnight(r) && <span className="block text-[11px] font-normal text-gray-500">למחרת</span>}
                </span>
                {!firstOfDay
                  ? <button type="button" onClick={() => removeShift(r.key)} aria-label={`מחיקת משמרת ${label}`} title="מחיקת המשמרת" className="h-9 w-9 rounded-lg text-lg text-gray-500 hover:bg-gray-100">×</button>
                  : lastOfDay && (r.start || r.end) && shifts < MAX_SHIFTS_PER_DAY
                    ? <button type="button" onClick={() => addShift(r)} aria-label={`עוד משמרת ${label}`} title="עוד משמרת באותו יום" className="h-9 w-9 rounded-lg text-lg text-gray-500 hover:bg-gray-100">+</button>
                    : <span />}
              </li>
            );
          })}
        </ul>
      </div>

      <label className="block text-sm font-semibold">
        הערות (לא חובה)
        <textarea name="notes" rows={2} maxLength={300} value={notes} onChange={(e) => { setNotes(e.target.value); changed(); }} className="input mt-1.5 bg-gray-50" />
      </label>

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gray-900 px-4 py-3 text-white shadow-lg">
        <span className="text-lg font-extrabold">סה״כ {fmtMinutes(total)} שעות <span className="text-sm font-normal text-gray-300">· {workDays(entries)} ימי עבודה</span></span>
        <span role="status" className={`text-sm ${save.state === "error" ? "font-semibold text-red-300" : "text-gray-300"}`}>
          {saveText}
          {save.state === "error" && <button type="button" onClick={flush} className="ms-2 underline">ניסיון נוסף</button>}
        </span>
      </div>

      {canSubmit ? (
        <div className="space-y-4">
          <div>
            <div className="text-sm font-semibold mb-1.5">חתימה</div>
            <SignaturePad name="signature" initial={savedSignature} />
          </div>
          <p className="rounded-xl bg-gray-50 px-3 py-2.5 text-sm text-gray-600">
            יעבור לאישור: <b>{approver}</b>, ואחרי האישור להנהלת החשבונות. דוח שלא נשלח עד סוף החודש נשלח אוטומטית בערב היום האחרון.
          </p>
          {state.error && <p role="alert" className="text-sm font-semibold text-red-600">{state.error}</p>}
          <button disabled={submitting} className="btn-primary w-full min-h-12 text-base font-bold">{submitting ? "שולח..." : "שליחה לאישור"}</button>
        </div>
      ) : (
        <p className="rounded-xl bg-gray-50 px-3 py-2.5 text-sm text-gray-600">אפשר למלא מראש, הכול נשמר. השליחה לאישור תיפתח כשהחודש יתחיל.</p>
      )}
    </form>
  );
}

/** 24-hour time typed with the number keypad: 8, 830 and 08:30 all work. */
function TimeInput({ value, onChange, label }: { value: string | null; onChange: (v: string | null) => void; label: string }) {
  const [text, setText] = useState(value ?? "");
  const [bad, setBad] = useState(false);
  const commit = (raw: string) => {
    if (!raw.trim()) { setBad(false); if (value) onChange(null); return; }
    const t = parseTime(raw);
    setBad(!t);
    if (t) setText(t);
    if (t !== value) onChange(t);
  };
  return (
    <input aria-label={label} aria-invalid={bad} title={bad ? "שעה לא תקינה, למשל 08:30" : undefined}
      dir="ltr" inputMode="numeric" autoComplete="off" maxLength={5} placeholder="--:--" value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        if (/^(\d{4}|\d{2}:\d{2})$/.test(v)) commit(v); // complete: no need to leave the field
      }}
      onBlur={(e) => commit(e.target.value)}
      className={`input min-w-0 px-1 text-center text-base ${bad ? "border-red-500 bg-red-50" : value ? "font-semibold" : ""}`} />
  );
}
