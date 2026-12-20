import { NextResponse, type NextRequest } from "next/server";
import { sendMonthlyReports } from "@/lib/report";

// Runs daily (vercel.json). On the last day of the month (Israel time) it emails each finance team
// the absences that fall in that month. ?month=YYYY-MM&force=1 sends a specific month on demand.
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const params = req.nextUrl.searchParams;
  const force = params.get("force") === "1";

  const il = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(d); // YYYY-MM-DD
  const today = il(new Date());
  const tomorrow = il(new Date(Date.now() + 86_400_000));
  const month = /^\d{4}-\d{2}$/.test(params.get("month") ?? "") ? params.get("month")! : today.slice(0, 7);
  if (!force && tomorrow.slice(0, 7) === today.slice(0, 7)) return NextResponse.json({ skipped: "not the last day of the month" });

  const result = await sendMonthlyReports(month, force);
  return NextResponse.json({ month, result });
}
