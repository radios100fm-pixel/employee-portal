export type Show = { start: number; duration: number; name: string; host: string };
export type WeekSchedule = Record<string, Show[]>; // keys Sun..Sat, start in minutes from midnight

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const DAY_NAMES_HE: Record<string, string> = {
  Sun: "ראשון", Mon: "שני", Tue: "שלישי", Wed: "רביעי", Thu: "חמישי", Fri: "שישי", Sat: "שבת",
};

/** Current day key and minute of day in Israel time. */
export function israelNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jerusalem", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: get("weekday"), minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

/** The show on air now, including a show that started yesterday and runs past midnight. */
export function onAirNow(week: WeekSchedule, date = new Date()): Show | null {
  const { day, minute } = israelNow(date);
  const today = week[day] ?? [];
  const hit = today.find((s) => s.start <= minute && minute < s.start + s.duration);
  if (hit) return hit;
  const prevDay = DAYS[(DAYS.indexOf(day as (typeof DAYS)[number]) + 6) % 7];
  return (week[prevDay] ?? []).find((s) => s.start + s.duration > 1440 + minute && s.start <= 1440) ?? null;
}

export function fmtTime(min: number) {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
