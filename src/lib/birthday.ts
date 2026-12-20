/** Today's month-day in Israel, e.g. "12-20". */
export function todayMonthDay(date = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", month: "2-digit", day: "2-digit" }).format(date);
  return p; // "MM-DD"
}

/** True if a birthday (YYYY-MM-DD) is celebrated today. Feb 29 birthdays are celebrated on Feb 28 in other years. */
export function isBirthdayToday(birthday: string | null, date = new Date()) {
  if (!birthday) return false;
  const md = birthday.slice(5);
  const today = todayMonthDay(date);
  if (md === today) return true;
  if (md === "02-29" && today === "02-28") {
    const y = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric" }).format(date));
    return !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0));
  }
  return false;
}
