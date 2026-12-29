// Monthly hours reports: shared by the form (browser), the pages, the emails and the PDF.
import { dayOfWeek } from "./shifts";

export type HoursEntry = { date: string; start: string | null; end: string | null }; // times are "HH:MM"

export type HoursStatus = "draft" | "pending" | "approved" | "rejected";

export type HoursReport = {
  id: string;
  employee_id: string;
  station_id: string;
  month: string; // YYYY-MM
  entries: HoursEntry[];
  total_minutes: number;
  notes: string | null;
  status: HoursStatus;
  employee_signature: string | null;
  auto_submitted: boolean;
  submitted_at: string | null;
  manager_id: string | null;
  manager_signature: string | null;
  manager_notes: string | null; // written on approval
  decided_at: string | null;
  reject_reason: string | null;
  finance_sent_at: string | null;
  finance_pending: boolean;
  created_at: string;
  updated_at: string;
};

/** What the form exchanges with the server. version = when this copy was stored. */
export type HoursSaved = { entries: HoursEntry[]; notes: string; status: HoursStatus; version: string };

export const HOURS_STATUS: Record<HoursStatus, { label: string; cls: string }> = {
  draft: { label: "טיוטה", cls: "bg-gray-100 text-gray-600" },
  pending: { label: "ממתין לאישור", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "אושר", cls: "bg-green-100 text-green-800" },
  rejected: { label: "הוחזר לתיקון", cls: "bg-red-100 text-red-800" },
};

/** How far the employee can move from the current month. */
export const MONTHS_BACK = 4;
export const MONTHS_AHEAD = 2;
export const MAX_SHIFTS_PER_DAY = 4;
const MAX_SHIFT_MIN = 16 * 60;

export const isMonth = (s: unknown): s is string => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export const inWindow = (month: string, current: string) =>
  month >= addMonths(current, -MONTHS_BACK) && month <= addMonths(current, MONTHS_AHEAD);

/** Every date of the month, YYYY-MM-DD. */
export function monthDates(month: string) {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
}

const DAY_LETTER = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];
export const dayLetter = (date: string) => DAY_LETTER[dayOfWeek(date)];
export const isWeekend = (date: string) => dayOfWeek(date) >= 5;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** What people type ("8", "830", "16:5", "1630") -> "HH:MM", or null if it isn't a time. */
export function parseTime(raw: string): string | null {
  const s = raw.trim();
  let h: string, m: string;
  const sep = s.match(/^(\d{1,2})[:.](\d{1,2})$/);
  if (sep) [h, m] = [sep[1], sep[2].padStart(2, "0")];
  else if (/^\d{1,2}$/.test(s)) [h, m] = [s, "00"];
  else if (/^\d{3,4}$/.test(s)) [h, m] = [s.slice(0, -2), s.slice(-2)];
  else return null;
  const t = `${h.padStart(2, "0")}:${m}`;
  return TIME.test(t) ? t : null;
}

export const isComplete = (e: HoursEntry) => !!e.start && !!e.end;
/** The shift ends after midnight, on the next day. */
export const crossesMidnight = (e: HoursEntry) => !!e.start && !!e.end && e.end < e.start;

/** Length of a shift in minutes; 0 while a time is missing. */
export function entryMinutes(e: HoursEntry) {
  if (!e.start || !e.end) return 0;
  return toMin(e.end) - toMin(e.start) + (crossesMidnight(e) ? 1440 : 0);
}

export const totalMinutes = (entries: HoursEntry[]) => entries.reduce((sum, e) => sum + entryMinutes(e), 0);
export const incompleteCount = (entries: HoursEntry[]) => entries.filter((e) => !isComplete(e)).length;
export const workDays = (entries: HoursEntry[]) => new Set(entries.filter(isComplete).map((e) => e.date)).size;

/** 2535 -> "42:15" */
export const fmtMinutes = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
/** 2535 -> "42.25", for payroll */
export const fmtDecimal = (min: number) => String(Math.round((min / 60) * 100) / 100);

/** Checks and orders entries that came from the browser. Rows with no times are dropped. Null = not valid data. */
export function cleanEntries(raw: unknown, month: string): HoursEntry[] | null {
  if (!Array.isArray(raw) || raw.length > 31 * MAX_SHIFTS_PER_DAY) return null;
  const dates = new Set(monthDates(month));
  const perDay = new Map<string, number>();
  const out: HoursEntry[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object" || !dates.has(x.date)) return null;
    for (const t of [x.start, x.end]) if (t !== null && !(typeof t === "string" && TIME.test(t))) return null;
    if (!x.start && !x.end) continue;
    const n = (perDay.get(x.date) ?? 0) + 1;
    if (n > MAX_SHIFTS_PER_DAY) return null;
    perDay.set(x.date, n);
    out.push({ date: x.date, start: x.start, end: x.end });
  }
  const key = (e: HoursEntry) => `${e.date} ${e.start ?? e.end}`;
  return out.sort((a, b) => key(a).localeCompare(key(b)));
}

const short = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;

/** What stops the employee from sending the report, in Hebrew; null when it can be sent. */
export function submitProblem(entries: HoursEntry[]): string | null {
  if (entries.length === 0) return "עוד לא מילאת שעות בחודש הזה.";
  const missing = entries.find((e) => !isComplete(e));
  if (missing) return `ב-${short(missing.date)} חסרה שעת ${missing.start ? "יציאה" : "כניסה"}.`;
  let prevEnd = 0;
  let prevDate = "";
  for (const e of entries) {
    const len = entryMinutes(e);
    if (len === 0) return `ב-${short(e.date)} שעת הכניסה והיציאה זהות.`;
    if (len > MAX_SHIFT_MIN) return `ב-${short(e.date)} רשומה משמרת של ${fmtMinutes(len)} שעות. בדקו את השעות.`;
    const start = Date.parse(`${e.date}T00:00:00Z`) / 60_000 + toMin(e.start!);
    if (prevDate && start < prevEnd) return `ב-${short(e.date)} יש משמרת שחופפת למשמרת הקודמת.`;
    prevEnd = start + len;
    prevDate = e.date;
  }
  return null;
}

/** One table row per shift, and one empty row for each day without work (like the paper form). */
export function reportRows(month: string, entries: HoursEntry[]) {
  return monthDates(month).flatMap((date) => {
    const mine = entries.filter((e) => e.date === date);
    return mine.length
      ? mine.map((e, i) => ({ date, first: i === 0, entry: e as HoursEntry | null }))
      : [{ date, first: true, entry: null }];
  });
}
