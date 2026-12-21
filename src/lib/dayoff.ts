import type { DayoffRequest, DayoffStatus } from "./types";

export const STATUS: Record<DayoffStatus, { label: string; cls: string }> = {
  pending_manager: { label: "ממתינה למנהל/ת", cls: "bg-amber-100 text-amber-800" },
  pending_ceo: { label: "ממתינה למנכ״ל", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "אושרה", cls: "bg-green-100 text-green-800" },
  rejected: { label: "נדחתה", cls: "bg-red-100 text-red-800" },
  cancelled: { label: "בוטלה", cls: "bg-gray-100 text-gray-600" },
};

/** Calendar days between two ISO dates, inclusive. */
export function countDays(start: string, end: string, halfDay: boolean) {
  if (halfDay) return 0.5;
  const ms = new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime();
  return Math.round(ms / 86_400_000) + 1;
}

/** YYYY-MM-DD -> DD/MM/YYYY */
export function fmtDate(d: string) {
  const [y, m, day] = d.slice(0, 10).split("-");
  return `${day}/${m}/${y}`;
}

export function fmtRange(r: Pick<DayoffRequest, "start_date" | "end_date" | "half_day">) {
  if (r.start_date === r.end_date) return `${fmtDate(r.start_date)}${r.half_day ? " (חצי יום)" : ""}`;
  return `${fmtDate(r.start_date)} – ${fmtDate(r.end_date)}`;
}

export function fmtDays(n: number) {
  return n === 0.5 ? "חצי יום" : n === 1 ? "יום אחד" : `${n} ימים`;
}

export function fmtDateTime(ts: string) {
  // DD/MM/YYYY HH:MM, Israel time
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
