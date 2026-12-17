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

export function fmtDate(d: string) {
  const [y, m, day] = d.split("-");
  return `${Number(day)}.${Number(m)}.${y.slice(2)}`;
}

export function fmtRange(r: Pick<DayoffRequest, "start_date" | "end_date" | "half_day">) {
  if (r.start_date === r.end_date) return `${fmtDate(r.start_date)}${r.half_day ? " (חצי יום)" : ""}`;
  return `${fmtDate(r.start_date)} – ${fmtDate(r.end_date)}`;
}

export function fmtDays(n: number) {
  return n === 0.5 ? "חצי יום" : n === 1 ? "יום אחד" : `${n} ימים`;
}

export function fmtDateTime(ts: string) {
  return new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }).format(new Date(ts));
}
