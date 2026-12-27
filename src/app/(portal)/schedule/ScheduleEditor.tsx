"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ShowRow } from "@/lib/types";
import { fmtTime } from "@/lib/schedule";
import { deleteShow, saveShow } from "./actions";

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const HOUR = 40; // px per hour
const PX_PER_MIN = HOUR / 60;
const SNAP = 30; // minutes
const COLORS = ["#e11d48", "#db2777", "#9333ea", "#7c3aed", "#4f46e5", "#2563eb", "#0891b2", "#0d9488", "#059669", "#d97706", "#475569"];

type Drag = {
  id: string;
  mode: "move" | "resize";
  x0: number;
  y0: number;
  orig: ShowRow;
  moved: boolean;
};

type Draft = Omit<ShowRow, "id"> & { id?: string };

const snap = (m: number) => Math.round(m / SNAP) * SNAP;
const clash = (list: ShowRow[], s: Draft) =>
  list.find((o) => o.id !== s.id && o.day === s.day && o.start_min < s.start_min + s.duration_min && s.start_min < o.start_min + o.duration_min);

export default function ScheduleEditor({ stationId, initial, canEdit, today, nowMin }: {
  stationId: string;
  initial: ShowRow[];
  canEdit: boolean;
  today: number;
  nowMin: number;
}) {
  const [shows, setShows] = useState(initial);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [preview, setPreview] = useState<ShowRow | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toast, setToast] = useState("");
  const [mobileDay, setMobileDay] = useState(today);
  const scroller = useRef<HTMLDivElement>(null);
  const cols = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => setShows(initial), [initial]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 6 * HOUR });
  }, [stationId]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const byDay = useMemo(() => {
    const m: ShowRow[][] = [[], [], [], [], [], [], []];
    for (const s of shows) m[s.day].push(preview && s.id === preview.id ? preview : s);
    return m;
  }, [shows, preview]);

  async function persist(next: Draft, rollback: ShowRow[]) {
    const res = await saveShow({ ...next, station_id: stationId });
    if (!res.ok) {
      setShows(rollback);
      setToast(res.error);
      return false;
    }
    setShows((list) => (next.id ? list.map((s) => (s.id === next.id ? res.show : s)) : [...list, res.show]));
    return true;
  }

  // ---- drag & resize ----
  function onPointerDown(e: React.PointerEvent, s: ShowRow, mode: Drag["mode"]) {
    if (!canEdit) {
      setDraft(null);
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    setDrag({ id: s.id, mode, x0: e.clientX, y0: e.clientY, orig: s, moved: false });
  }

  useEffect(() => {
    if (!drag) return;
    function dayAt(x: number) {
      const i = cols.current.findIndex((c) => {
        const r = c?.getBoundingClientRect();
        return r && x >= r.left && x <= r.right;
      });
      return i === -1 ? null : i;
    }
    function move(e: PointerEvent) {
      const dy = e.clientY - drag!.y0;
      const dMin = snap(dy / PX_PER_MIN);
      const o = drag!.orig;
      let next: ShowRow;
      if (drag!.mode === "resize") {
        next = { ...o, duration_min: Math.max(SNAP, Math.min(1440 - o.start_min, o.duration_min + dMin)) };
      } else {
        const day = dayAt(e.clientX) ?? o.day;
        next = { ...o, day, start_min: Math.max(0, Math.min(1440 - o.duration_min, o.start_min + dMin)) };
      }
      const moved = drag!.moved || Math.abs(dy) > 4 || Math.abs(e.clientX - drag!.x0) > 4;
      if (moved !== drag!.moved) setDrag({ ...drag!, moved });
      setPreview(next);
    }
    async function up() {
      const d = drag!;
      const p = preview;
      setDrag(null);
      setPreview(null);
      if (!d.moved || !p) {
        setDraft({ ...d.orig });
        return;
      }
      if (p.day === d.orig.day && p.start_min === d.orig.start_min && p.duration_min === d.orig.duration_min) return;
      if (clash(shows, p)) {
        setToast(`חופף לתוכנית "${clash(shows, p)!.name}"`);
        return;
      }
      const before = shows;
      setShows(shows.map((s) => (s.id === p.id ? p : s)));
      await persist(p, before);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [drag, preview, shows]); // eslint-disable-line react-hooks/exhaustive-deps

  function onEmptyClick(e: React.MouseEvent<HTMLDivElement>, day: number) {
    if (!canEdit || e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    const start = Math.min(1380, Math.floor((e.clientY - r.top) / PX_PER_MIN / 60) * 60);
    setDraft({ station_id: stationId, day, start_min: start, duration_min: 60, name: "", host: "", color: COLORS[0] });
  }

  async function saveDraft() {
    if (!draft) return;
    if (!draft.name.trim()) {
      setToast("יש לתת שם לתוכנית.");
      return;
    }
    if (draft.start_min + draft.duration_min > 1440) {
      setToast("התוכנית חורגת מסוף היום.");
      return;
    }
    const c = clash(shows, draft);
    if (c) {
      setToast(`חופף לתוכנית "${c.name}"`);
      return;
    }
    if (await persist(draft, shows)) setDraft(null);
  }

  async function removeDraft() {
    if (!draft?.id) return;
    const before = shows;
    setShows(shows.filter((s) => s.id !== draft.id));
    setDraft(null);
    const res = await deleteShow(draft.id);
    if (!res.ok) {
      setShows(before);
      setToast("המחיקה נכשלה.");
    }
  }

  const block = (s: ShowRow) => {
    const isDragging = drag?.id === s.id && drag.moved;
    const bad = isDragging && preview && clash(shows, preview);
    const live = s.day === today && s.start_min <= nowMin && nowMin < s.start_min + s.duration_min;
    return (
      <div
        key={s.id}
        onPointerDown={(e) => onPointerDown(e, s, "move")}
        onClick={() => !canEdit && setDraft({ ...s })}
        className={`absolute inset-x-[3px] rounded-[9px] px-2 py-1 text-white overflow-hidden select-none touch-none ${canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${isDragging ? "z-20 shadow-xl opacity-90" : "z-10"} ${bad ? "ring-2 ring-red-500" : ""} ${live ? "ring-2 ring-offset-1 ring-gray-900" : ""}`}
        style={{ top: s.start_min * PX_PER_MIN + 1, height: s.duration_min * PX_PER_MIN - 3, background: s.color }}
      >
        <div className="text-[13px] font-bold leading-tight truncate">{s.name}</div>
        {s.duration_min >= 60 && <div className="text-[11px] opacity-90 truncate">{s.host}</div>}
        {s.duration_min >= 90 && <div className="text-[11px] opacity-75" dir="ltr">{fmtTime(s.start_min)}–{fmtTime(s.start_min + s.duration_min)}</div>}
        {canEdit && (
          <div onPointerDown={(e) => onPointerDown(e, s, "resize")} className="absolute inset-x-0 bottom-0 h-2.5 cursor-ns-resize flex items-center justify-center">
            <span className="h-[3px] w-6 rounded bg-white/80" />
          </div>
        )}
      </div>
    );
  };

  const timeOptions = Array.from({ length: 48 }, (_, i) => i * 30);
  const durOptions = [30, 60, 90, 120, 150, 180, 240, 300, 360, 420, 480, 600];

  return (
    <>
      {/* Phone: one day at a time, as a list */}
      <div className="md:hidden space-y-3">
        <div className="flex gap-1 overflow-x-auto pb-1">
          {DAY_NAMES.map((n, i) => (
            <button key={i} onClick={() => setMobileDay(i)}
              className={`rounded-full px-3.5 min-h-10 text-sm whitespace-nowrap border ${mobileDay === i ? "bg-gray-900 text-white border-gray-900" : "bg-white border-gray-300"}`}>
              {n}
            </button>
          ))}
        </div>
        <div className="card p-0 divide-y divide-gray-100">
          {byDay[mobileDay].sort((a, b) => a.start_min - b.start_min).map((s) => (
            <div key={s.id} className="flex items-center gap-3 p-3">
              <span className="w-1.5 self-stretch rounded-full" style={{ background: s.color }} />
              <span className="w-24 text-sm text-gray-500" dir="ltr">{fmtTime(s.start_min)}–{fmtTime(s.start_min + s.duration_min)}</span>
              <span>
                <span className="block font-semibold">{s.name}</span>
                {s.host && <span className="block text-sm text-gray-500">{s.host}</span>}
              </span>
            </div>
          ))}
        </div>
        {canEdit && <p className="text-sm text-gray-500">עריכת הלוח זמינה במחשב או בטאבלט.</p>}
      </div>

      {/* Tablet / desktop: the weekly grid */}
      <div className="hidden md:block card p-3">
        <div className="flex min-w-[860px] pe-1 pb-2 border-b border-gray-100">
          <div className="w-12 flex-none" />
          {DAY_NAMES.map((n, i) => (
            <div key={i} className={`flex-1 text-center text-sm font-bold ${i === today ? "text-rose-600" : ""}`}>{n}</div>
          ))}
        </div>
        <div ref={scroller} className="max-h-[70vh] overflow-auto">
          <div className="flex min-w-[860px] relative">
            <div className="w-12 flex-none">
              {Array.from({ length: 24 }, (_, h) => (
                // Shift the text only: a negative margin on the row adds up hour after hour and drifts from the shows.
                <div key={h} style={{ height: HOUR }} className="text-[11px] leading-none text-gray-400" dir="ltr">
                  <span className={`relative block ${h === 0 ? "" : "-top-[5px]"}`}>{String(h).padStart(2, "0")}:00</span>
                </div>
              ))}
            </div>
            {byDay.map((list, day) => (
              <div
                key={day}
                ref={(el) => { cols.current[day] = el; }}
                onClick={(e) => onEmptyClick(e, day)}
                className={`relative flex-1 border-s border-gray-100 ${day === today ? "bg-rose-50/40" : ""} ${canEdit ? "cursor-cell" : ""}`}
                style={{ height: 24 * HOUR, backgroundImage: "repeating-linear-gradient(to bottom, #f3f4f6 0 1px, transparent 1px 40px)" }}
              >
                {list.map(block)}
                {day === today && (
                  <div className="absolute inset-x-0 z-30 pointer-events-none border-t-2 border-rose-500" style={{ top: nowMin * PX_PER_MIN }}>
                    <span className="absolute -top-1.5 -start-1 h-2.5 w-2.5 rounded-full bg-rose-500" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Show details / edit dialog */}
      {draft && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4" onClick={() => setDraft(null)}>
          <div className="w-full max-w-md rounded-3xl bg-white p-6 space-y-4" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            {canEdit ? (
              <>
                <h2 className="text-xl font-bold">{draft.id ? "עריכת תוכנית" : "תוכנית חדשה"} · {DAY_NAMES[draft.day]}</h2>
                <label className="block text-sm font-semibold">שם התוכנית
                  <input autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="input mt-1" />
                </label>
                <label className="block text-sm font-semibold">מגיש/ה
                  <input value={draft.host} onChange={(e) => setDraft({ ...draft, host: e.target.value })} className="input mt-1" />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm font-semibold">שעת התחלה
                    <select value={draft.start_min} onChange={(e) => setDraft({ ...draft, start_min: Number(e.target.value) })} className="input mt-1" dir="ltr">
                      {timeOptions.map((m) => <option key={m} value={m}>{fmtTime(m)}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold">משך
                    <select value={draft.duration_min} onChange={(e) => setDraft({ ...draft, duration_min: Number(e.target.value) })} className="input mt-1">
                      {[...new Set([...durOptions, draft.duration_min])].sort((a, b) => a - b).map((m) => (
                        <option key={m} value={m}>{m % 60 === 0 ? `${m / 60} שע׳` : `${(m / 60).toFixed(1)} שע׳`}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div>
                  <div className="text-sm font-semibold mb-1.5">צבע</div>
                  <div className="flex flex-wrap gap-2">
                    {COLORS.map((c) => (
                      <button key={c} type="button" aria-label={`צבע ${c}`} onClick={() => setDraft({ ...draft, color: c })}
                        className={`h-8 w-8 rounded-full ${draft.color === c ? "ring-2 ring-offset-2 ring-gray-900" : ""}`} style={{ background: c }} />
                    ))}
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <button onClick={saveDraft} className="btn-primary flex-1 min-h-11">שמירה</button>
                  {draft.id && <button onClick={removeDraft} className="btn-secondary text-red-700 min-h-11">מחיקה</button>}
                  <button onClick={() => setDraft(null)} className="btn-secondary min-h-11">ביטול</button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: draft.color }} /><span className="text-sm text-gray-500">{DAY_NAMES[draft.day]}</span></div>
                <h2 className="text-2xl font-bold">{draft.name}</h2>
                {draft.host && <p className="text-gray-600">{draft.host}</p>}
                <p className="text-gray-500" dir="ltr" style={{ textAlign: "right" }}>{fmtTime(draft.start_min)}–{fmtTime(draft.start_min + draft.duration_min)}</p>
                <button onClick={() => setDraft(null)} className="btn-secondary w-full">סגירה</button>
              </>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 inset-x-0 z-50 flex justify-center pointer-events-none">
          <div className="rounded-xl bg-gray-900 text-white px-4 py-3 text-sm shadow-lg">{toast}</div>
        </div>
      )}
    </>
  );
}
