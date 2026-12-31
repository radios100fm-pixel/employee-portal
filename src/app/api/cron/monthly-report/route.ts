import { NextResponse, type NextRequest } from "next/server";
import { addMonths } from "@/lib/hours";
import { sendAbsenceReports } from "@/lib/report";

export const maxDuration = 60;

// Runs daily (vercel.json). On the last day of the month (Israel time) it emails each finance team
// two emails: the days off, and the sick / reserve days, that fall in that month. The first three days of the next month
// send whatever failed. (The third email, hours reports, goes out from the hours-reports job.) ?month=YYYY-MM&force=1 sends a specific month on demand.
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const params = req.nextUrl.searchParams;
  const force = params.get("force") === "1";

  const il = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(d); // YYYY-MM-DD
  const today = il(new Date());
  const tomorrow = il(new Date(Date.now() + 86_400_000));
  const lastDay = tomorrow.slice(0, 7) !== today.slice(0, 7);
  const catchUp = !lastDay && Number(today.slice(8)) <= 3;
  const month = /^\d{4}-\d{2}$/.test(params.get("month") ?? "") ? params.get("month")! : catchUp ? addMonths(today.slice(0, 7), -1) : today.slice(0, 7);
  if (!force && !lastDay && !catchUp) return NextResponse.json({ skipped: "not the last day of the month" });

  const result = await sendAbsenceReports(month, force);
  return NextResponse.json({ month, result });
}
