"use client";

import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import {
  MAX_SHIFTS_PER_DAY, crossesMidnight, dayLetter, entryMinutes, fmtMinutes, isWeekend, monthDates, parseTime, totalMinutes, workDays,
  type HoursEntry, type HoursSaved,
} from "@/lib/hours";
import { submitHours, type SubmitState } from "./actions";

type Row = HoursEntry & { key: number };
type Content = { entries: HoursEntry[]; notes: string };
type Props = {
  month: string;
  today: string;
  initial: HoursEntry[];
  initialNotes: string;
  savedSignature: string | null;
  canSubmit: boolean; // false for a month that hasn't started
  approver: string;
};
type SaveState = { state: "loading" | "idle" | "dirty" | "saving" | "saved" | "error" | "conflict"; error?: string };

const OFFLINE = "אין חיבור. השינויים עוד לא נשמרו.";
const same = (a: Content, b: Content) =>
  a.notes.trim() === b.notes.trim() && JSON.stringify(a.entries.map((e) => [e.date, e.start, e.end])) === JSON.stringify(b.entries.map((e) => [e.date, e.start, e.end]));

// The last save on its way to the server. Outlives the form, so a form that opens right after waits for it.
let sending: Promise<unknown> = Promise.resolve();

let nextKey = 0;
const toRows = (month: string, entries: HoursEntry[]): Row[] =>
  monthDates(month).flatMap((date) => {
    const mine = entries.filter((e) => e.date === date);
    return mine.length ? mine : [{ date, start: null, end: null }];
  }).map((e) => ({ ...e, key: nextKey++ }));

/** Every day of the month with entry / exit times. Saves by itself a moment after each change. */
export default function HoursForm({ month, today, initial, initialNotes, savedSignature, canSubmit, approver }: Props) {
  const [rows, setRows] = useState<Row[]>(() => toRows(month, initial));
  const [notes, setNotes] = useState(initialNotes);
  const [save, setSave] = useState<SaveState>({ state: "loading" });
  const [state, submit, submitting] = useActionState<SubmitState, FormData>(submitHours, {});
  const [flushing, setFlushing] = useState(false);

  const entries = rows.filter((r) => r.start || r.end).map(({ date, start, end }) => ({ date, start, end }));
  const latest = useRef<Content>({ entries, notes });
  useEffect(() => { latest.current = { entries, notes }; });
  const made = useRef(0); // changes made
  const stored = useRef(0); // changes saved
  const version = useRef<string | null>(null); // the stored copy this form is based on
  const lastSent = useRef<Content | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Shows what is stored now. The page itself can be an old copy: that is what the back button brings. */
  const load = useCallback(async () => {
    try {
      await sending;
      const before = made.current;
      const res = await fetch(`/hours/data?month=${month}`, { cache: "no-store" });
      if (!res.ok || res.redirected) throw new Error();
      const { saved } = (await res.json()) as { saved: HoursSaved | null };
      if (made.current !== before) return; // typed meanwhile (the tab was already open): saving checks the version
      if (saved && saved.status !== "draft" && saved.status !== "rejected") { window.location.assign(`/hours?month=${month}`); return; } // already sent
      version.current = saved?.version ?? null;
      const now = { entries: saved?.entries ?? [], notes: saved?.notes ?? "" };
      if (!same(now, latest.current)) { setRows(toRows(month, now.entries)); setNotes(now.notes); }
      stored.current = made.current;
      setSave({ state: "idle" });
    } catch {
      setSave((s) => (s.state === "loading" ? { state: "loading", error: "טעינת השעות השמורות נכשלה." } : s));
    }
  }, [month]);

  /** Saves what changed. True when everything is stored. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    const run = async (): Promise<boolean> => {
      if (stored.current === made.current) return true;
      const v = made.current;
      const content = latest.current;
      const post = () => fetch("/hours/data", {
        method: "POST", keepalive: true, // finishes even if the page is closed
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, version: version.current, ...content }),
      });
      setSave({ state: "saving" });
      try {
        let res = await post();
        let body = (res.redirected ? {} : await res.json()) as { saved?: HoursSaved | null; error?: string };
        if (res.status === 409 && body.saved && lastSent.current && same(body.saved, lastSent.current)) {
          // The stored copy is our own previous save, whose answer never arrived.
          version.current = body.saved.version;
          res = await post();
          body = await res.json();
        }
        lastSent.current = content;
        if (res.status === 409) { setSave({ state: "conflict" }); return false; }
        if (!body.saved) { setSave({ state: "error", error: body.error ?? "החיבור לפורטל פג. רעננו את הדף והתחברו שוב." }); return false; }
        version.current = body.saved.version;
        stored.current = v;
        if (v === made.current) setSave({ state: "saved" });
        return v === made.current;
      } catch {
        lastSent.current = content;
        setSave({ state: "error", error: OFFLINE });
        return false;
      }
    };
    const mine = sending.then(run); // one at a time, in order
    sending = mine;
    return mine;
  }, [month]);

  const changed = () => {
    made.current++;
    setSave((s) => (s.state === "conflict" ? s : { state: "dirty" }));
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  };

  // Opening: get the stored copy. Leaving (another page, another app, closing): save what's left.
  useEffect(() => {
    void load();
    const visibility = () => {
      if (document.visibilityState === "hidden") void flush();
      else if (stored.current === made.current) void load();
    };
    const leaving = () => void flush();
    const warn = (e: BeforeUnloadEvent) => { if (stored.current !== made.current) { void flush(); e.preventDefault(); } };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leaving);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leaving);
      window.removeEventListener("beforeunload", warn);
      void flush();
    };
  }, [load, flush]);

  const setTime = (key: number, field: "start" | "end", value: string | null) => {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
    changed();
  };
  const addShift = (after: Row) => {
    const key = nextKey++;
    setRows((all) => {
      const i = all.findLastIndex((r) => r.date === after.date);
      return [...all.slice(0, i + 1), { date: after.date, start: null, end: null, key }, ...all.slice(i + 1)];
    });
  };
  const removeShift = (key: number) => { setRows((all) => all.filter((r) => r.key !== key)); changed(); };

  const send = async (form: FormData) => {
    setFlushing(true);
    const ok = await flush();
    setFlushing(false);
    if (!ok) return; // the bar above says why
    form.set("version", version.current ?? "");
    startTransition(() => submit(form));
  };
  const busy = submitting || flushing;

  const total = totalMinutes(entries);
  const problem = save.state === "error" || save.state === "conflict" || !!save.error;
  const saveText = {
    loading: save.error ?? "טוען...", idle: "", dirty: "יש שינויים שלא נשמרו", saving: "שומר...", saved: "✓ נשמר", error: save.error,
    conflict: "הדוח עודכן בחלון או במכשיר אחר.",
  }[save.state];

  return (
    <form onSubmit={(e) => { e.preventDefault(); void send(new FormData(e.currentTarget)); }} className="space-y-5"
      onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); (e.target as HTMLElement).blur(); } }}>
      <input type="hidden" name="month" value={month} />

      <fieldset disabled={save.state === "loading"} className={`min-w-0 space-y-5 ${save.state === "loading" ? "opacity-60" : ""}`}>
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
      </fieldset>

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gray-900 px-4 py-3 text-white shadow-lg">
        <span className="text-lg font-extrabold">סה״כ {fmtMinutes(total)} שעות <span className="text-sm font-normal text-gray-300">· {workDays(entries)} ימי עבודה</span></span>
        <span className="flex items-center gap-3">
          <span role="status" className={`text-sm ${problem ? "font-semibold text-red-300" : "text-gray-300"}`}>{saveText}</span>
          {save.state === "conflict" || (save.state === "loading" && save.error) ? (
            <button type="button" onClick={() => { stored.current = made.current; setSave({ state: "loading" }); void load(); }} className="rounded-lg bg-white px-3 min-h-9 text-sm font-bold text-gray-900">טעינת הגרסה השמורה</button>
          ) : (
            <button type="button" disabled={save.state === "loading" || save.state === "saving"}
              onClick={async () => { if (await flush()) setSave({ state: "saved" }); }}
              className="rounded-lg bg-white px-4 min-h-9 text-sm font-bold text-gray-900 disabled:opacity-60">שמירה</button>
          )}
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
          <button disabled={busy || save.state === "loading"} className="btn-primary w-full min-h-12 text-base font-bold">{busy ? "שולח..." : "שליחה לאישור"}</button>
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
        else if (parseTime(v) !== value) onChange(parseTime(v)); // "9" already counts as 09:00, so it is saved even without leaving the field
      }}
      onBlur={(e) => commit(e.target.value)}
      className={`input min-w-0 px-1 text-center text-base ${bad ? "border-red-500 bg-red-50" : value ? "font-semibold" : ""}`} />
  );
}
