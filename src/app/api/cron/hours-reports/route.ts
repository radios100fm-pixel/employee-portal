import { NextResponse, type NextRequest } from "next/server";
import { runHoursJob } from "@/lib/hours-flow";

export const maxDuration = 60;

// Runs late every evening (vercel.json): at the end of the month sends the hours reports to the managers.
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runHoursJob());
}
