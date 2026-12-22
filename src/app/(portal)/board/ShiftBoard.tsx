"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { fmtTime } from "@/lib/schedule";
import { addDays, type ShiftReplacement } from "@/lib/shifts";
import type { ShowRow } from "@/lib/types";
import { acknowledgeShift, clearReplacement, setReplacement } from "./actions";

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const OTHER = "__other";
const key = (showId: string, date: string) => `${showId}|${date}`;
const shortDate = (date: string) => { const [, m, d] = date.split("-"); return `${Number(d)}.${Number(m)}`; };

type Editing = { show: ShowRow; date: string };

export default function ShiftBoard({ stationName, weekStartDate, offset, today, nowMin, shows, replacements, staff, canManage, myId }: {
  stationName: string;
  weekStartDate: string;
  offset: 0 | 1;
  today: string;
  nowMin: number;
  shows: ShowRow[];
  replacements: ShiftReplacement[];
  staff: { id: string; full_name: string }[];
  canManage: boolean;
  myId: string;
}) {
  const [reps, setReps] = useState(() => new Map(replacements.map((r) => [key(r.show_id, r.on_date), r])));
  useEffect(() => setReps(new Map(replacements.map((r) => [key(r.show_id, r.on_date), r]))), [replacements]);
  const dates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStartDate, i)), [weekStartDate]);
  const todayIdx = dates.indexOf(today);
  const [mobileDay, setMobileDay] = useState(Math.max(0, todayIdx));
  const [editing, setEditing] = useState<Editing | null>(null);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const byDay = useMemo(() => {
    const m: ShowRow[][] = [[], [], [], [], [], [], []];
    for (const s of shows) m[s.day].push(s);
    for (const d of m) d.sort((a, b) => a.start_min - b.start_min);
    return m;
  }, [shows]);
  const changes = reps.size;

  const isPast = (s: ShowRow, date: string) => date < today || (date === today && s.start_min + s.duration_min <= nowMin);

  function update(row: ShiftReplacement | null, showId: string, date: string) {
    setReps((old) => {
      const m = new Map(old);
      if (row) m.set(key(showId, date), row); else m.delete(key(showId, date));
      return m;
    });
  }

  const column = (i: number) => {
    const date = dates[i];
    return (
      <div key={date} className="space-y-1.5 min-w-0">
        {byDay[i].map((s) => (
          <Slot key={s.id} show={s} rep={reps.get(key(s.id, date)) ?? null} past={isPast(s, date)}
            live={date === today && s.start_min <= nowMin && nowMin < s.start_min + s.duration_min}
            canManage={canManage} myId={myId}
            onEdit={() => setEditing({ show: s, date })}
            onAck={(row) => update(row, s.id, date)} />
        ))}
        {byDay[i].length === 0 && <div className="text-sm text-gray-400 px-2 py-3">אין שידורים</div>}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">לוח שיבוצים · {stationName}</h1>
          <p className="text-sm text-gray-500">
            מי משדר בכל תוכנית השבוע ובשבוע הבא. ברירת המחדל היא השדרנים מלוח השידורים, והחלפות מסומנות בכתום.
            {canManage && " לחיצה על תוכנית מאפשרת לשבץ מחליף/ה."}
          </p>
        </div>
        <nav className="flex gap-1 rounded-xl bg-gray-200 p-1">
          {([["השבוע", ""], ["שבוע הבא", "?week=next"]] as const).map(([label, q], i) => (
            <Link key={label} href={`/board${q}`}
              className={`flex items-center rounded-lg px-3 min-h-9 text-sm ${offset === i ? "bg-white font-semibold shadow-sm" : "text-gray-600"}`}>
              {label} <span className="text-gray-400 ms-1.5" dir="ltr">{shortDate(addDays(weekStartDate, (i - offset) * 7))}–{shortDate(addDays(weekStartDate, (i - offset) * 7 + 6))}</span>
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-100 ring-2 ring-amber-400" /> החלפה</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-rose-50 ring-2 ring-rose-500" /> את/ה מחליף/ה</span>
        <span>{changes === 0 ? "אין החלפות בשבוע הזה" : `${changes} החלפות בשבוע הזה`}</span>
      </div>

      {/* Phone: one day at a time */}
      <div className="md:hidden space-y-3">
        <div className="flex gap-1 overflow-x-auto pb-1">
          {dates.map((d, i) => (
            <button key={d} onClick={() => setMobileDay(i)}
              className={`flex-none rounded-lg px-3 min-h-11 text-sm ${i === mobileDay ? "bg-gray-900 text-white font-semibold" : "bg-white border border-gray-200"}`}>
              {DAY_NAMES[i]} <span className="opacity-70">{shortDate(d)}</span>
              {byDay[i].some((s) => reps.has(key(s.id, d))) && <span className="inline-block h-2 w-2 rounded-full bg-amber-500 ms-1 align-middle" />}
            </button>
          ))}
        </div>
        {column(mobileDay)}
      </div>

      {/* Desktop: the whole week */}
      <div className="hidden md:grid grid-cols-7 gap-2">
        {dates.map((d, i) => (
          <div key={d} className={`rounded-xl px-2 py-1.5 text-center text-sm ${i === todayIdx ? "bg-gray-900 text-white" : "bg-white border border-gray-200"}`}>
            <span className="font-bold">{DAY_NAMES[i]}</span> <span className="opacity-70">{shortDate(d)}</span>
          </div>
        ))}
        {dates.map((_, i) => column(i))}
      </div>

      {editing && (
        <EditDialog editing={editing} rep={reps.get(key(editing.show.id, editing.date)) ?? null} staff={staff}
          onClose={() => setEditing(null)}
          onSaved={(row, msg) => { update(row, editing.show.id, editing.date); setEditing(null); setToast(msg); }} />
      )}
      {toast && (
        <div role="status" className="fixed bottom-4 inset-x-0 mx-auto w-fit rounded-xl bg-gray-900 text-white px-4 py-2.5 text-sm shadow-lg z-50">{toast}</div>
      )}
    </div>
  );
}

function Slot({ show, rep, past, live, canManage, myId, onEdit, onAck }: {
  show: ShowRow; rep: ShiftReplacement | null; past: boolean; live: boolean;
  canManage: boolean; myId: string; onEdit: () => void; onAck: (row: ShiftReplacement) => void;
}) {
  const [pending, start] = useTransition();
  const mine = rep?.replacement_id === myId;
  const time = <span dir="ltr" className="text-xs text-gray-500">{fmtTime(show.start_min)}–{fmtTime(show.start_min + show.duration_min)}</span>;
  const tone = mine ? "bg-rose-50 ring-2 ring-rose-500" : rep ? "bg-amber-50 ring-2 ring-amber-400" : "bg-white border border-gray-200";
  const editable = canManage && !past;

  const body = (
    <>
      <div className="flex items-center justify-between gap-1">
        {time}
        {live && <span className="text-[11px] font-semibold text-rose-600">● בשידור</span>}
        {rep && !live && <span className={`text-[11px] font-semibold rounded-full px-1.5 ${mine ? "bg-rose-600 text-white" : "bg-amber-400 text-amber-950"}`}>{mine ? "את/ה!" : "החלפה"}</span>}
      </div>
      <div className="font-semibold text-sm leading-snug break-words">{show.name}</div>
      {rep ? (
        <>
          <div className="text-sm font-bold text-amber-900 break-words">{rep.replacement_name}</div>
          {show.host && <div className="text-xs text-gray-500 break-words">במקום <s>{show.host}</s></div>}
          {rep.note && <div className="text-xs text-gray-600 break-words">{rep.note}</div>}
          {(canManage || mine) && rep.replacement_id && (
            <div className={`text-[11px] ${rep.seen_at ? "text-green-700" : "text-gray-500"}`}>{rep.seen_at ? "✓ אישר/ה שראה" : "ממתין לאישור"}</div>
          )}
        </>
      ) : (
        show.host && <div className="text-xs text-gray-600 break-words">{show.host}</div>
      )}
    </>
  );

  return (
    <div className={`rounded-xl p-2 space-y-0.5 ${tone} ${past ? "opacity-50" : ""}`}
      style={{ borderInlineStart: `4px solid ${show.color}` }}>
      {editable ? (
        <button type="button" onClick={onEdit} className="block w-full text-start space-y-0.5 cursor-pointer" aria-label={`שיבוץ ל${show.name}`}>{body}</button>
      ) : body}
      {mine && rep && !rep.seen_at && !past && (
        <button type="button" disabled={pending} className="btn-primary !py-1 !px-2 text-xs w-full mt-1"
          onClick={() => start(async () => { if ((await acknowledgeShift(rep.id)).ok) onAck({ ...rep, seen_at: new Date().toISOString() }); })}>
          קיבלתי
        </button>
      )}
    </div>
  );
}

function EditDialog({ editing, rep, staff, onClose, onSaved }: {
  editing: Editing; rep: ShiftReplacement | null; staff: { id: string; full_name: string }[];
  onClose: () => void; onSaved: (row: ShiftReplacement | null, msg: string) => void;
}) {
  const { show, date } = editing;
  const [who, setWho] = useState(rep ? (rep.replacement_id ?? OTHER) : "");
  const [name, setName] = useState(rep && !rep.replacement_id ? rep.replacement_name : "");
  const [note, setNote] = useState(rep?.note ?? "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const save = () => start(async () => {
    setError("");
    const res = await setReplacement({ showId: show.id, date, note, ...(who === OTHER ? { name } : { replacementId: who }) });
    if (!res.ok) return setError(res.error);
    onSaved(res.row, who === OTHER ? "נשמר." : "נשמר, והמחליף/ה קיבל/ה הודעה.");
  });
  const reset = () => start(async () => {
    setError("");
    const res = await clearReplacement(show.id, date);
    if (!res.ok) return setError(res.error);
    onSaved(null, "חזרה לשדרן/ית מהלוח.");
  });

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/40 p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="shift-title" className="card w-full max-w-md space-y-3" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 id="shift-title" className="font-bold text-lg">{show.name}</h2>
          <div className="text-sm text-gray-500">
            {DAY_NAMES[show.day]} {shortDate(date)} · <span dir="ltr">{fmtTime(show.start_min)}–{fmtTime(show.start_min + show.duration_min)}</span>
          </div>
          <div className="text-sm mt-1">בלוח: <b>{show.host || "ללא שדרן"}</b></div>
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-medium">מי מחליף/ה</span>
          <select className="input" value={who} onChange={(e) => setWho(e.target.value)} autoFocus>
            <option value="">בחירה…</option>
            {staff.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            <option value={OTHER}>מישהו אחר (בלי משתמש בקונסולה)</option>
          </select>
        </label>
        {who === OTHER && (
          <label className="block space-y-1">
            <span className="text-sm font-medium">שם</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </label>
        )}
        <label className="block space-y-1">
          <span className="text-sm font-medium">הערה <span className="text-gray-400 font-normal">(לא חובה)</span></span>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="למשל: מחלה, יום חופש" />
        </label>
        {who && who !== OTHER && <p className="text-xs text-gray-500">המחליף/ה יקבל/ו מייל והודעה בקונסולה, ותזכורת יום לפני.</p>}
        {error && <p className="text-sm text-rose-700">{error}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <button className="btn-primary" disabled={pending || !who || (who === OTHER && !name.trim())} onClick={save}>שמירה</button>
          {rep && <button className="btn-secondary" disabled={pending} onClick={reset}>החזרה לשדרן/ית מהלוח</button>}
          <button className="btn-secondary ms-auto" disabled={pending} onClick={onClose}>ביטול</button>
        </div>
      </div>
    </div>
  );
}
