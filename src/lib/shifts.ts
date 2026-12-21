import { fmtTime } from "./schedule";
import type { Profile } from "./types";

/** Stations that use the replacement board (לוח שיבוצים). */
export const BOARD_STATIONS = ["891fm"];

export type ShiftReplacement = {
  id: string;
  station_id: string;
  show_id: string;
  on_date: string; // YYYY-MM-DD
  start_min: number;
  duration_min: number;
  show_name: string;
  original_host: string;
  replacement_id: string | null;
  replacement_name: string;
  note: string | null;
  seen_at: string | null;
  reminded_at: string | null;
  created_by: string | null;
  updated_at: string;
};

/** Today's date in Israel, YYYY-MM-DD. */
export const ilToday = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(d);

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday, for a YYYY-MM-DD date. */
export const dayOfWeek = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Sunday that starts the current week (offset 0) or next week (offset 1), Israel time. */
export function weekStart(offset: 0 | 1 = 0, today = ilToday()) {
  return addDays(today, -dayOfWeek(today) + offset * 7);
}

const DAY_HE = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

/** "יום שני 22.12" */
export function dateLabel(date: string) {
  const [, m, d] = date.split("-");
  return `יום ${DAY_HE[dayOfWeek(date)]} ${Number(d)}.${Number(m)}`;
}

export const shiftTime = (r: Pick<ShiftReplacement, "start_min" | "duration_min">) =>
  `${fmtTime(r.start_min)}–${fmtTime(r.start_min + r.duration_min)}`;

/** Can this person assign replacements on this station's board? (admin, the station's approver, its schedule editors) */
export function canManageBoard(me: Profile, station: string, approverId: string | null) {
  return BOARD_STATIONS.includes(station) && (me.is_admin || me.schedule_editor_stations.includes(station) || approverId === me.id);
}

/** Can this person open the board at all? */
export function canViewBoard(me: Profile, station: string, approverId: string | null) {
  return BOARD_STATIONS.includes(station) && (me.station_id === station || canManageBoard(me, station, approverId));
}
