import { NextResponse, type NextRequest } from "next/server";
import { requireProfile } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanEntries, inWindow, isMonth, totalMinutes, type HoursReport, type HoursSaved } from "@/lib/hours";
import { ilToday } from "@/lib/shifts";

export const dynamic = "force-dynamic";

const reply = (body: { saved?: HoursSaved | null; error?: string; conflict?: boolean }, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const toSaved = (r: HoursReport): HoursSaved => ({ entries: r.entries, notes: r.notes ?? "", status: r.status, version: r.updated_at });

async function current(employeeId: string, month: string) {
  const { data, error } = await createAdminClient().from("hours_reports").select("*").eq("employee_id", employeeId).eq("month", month).maybeSingle();
  if (error) throw error;
  return data ? toSaved(data as HoursReport) : null;
}

/** My month as it is stored right now. The form asks for it whenever it opens, because the browser's back button shows an old copy of the page. */
export async function GET(req: NextRequest) {
  const me = await requireProfile();
  const month = req.nextUrl.searchParams.get("month");
  if (!isMonth(month)) return reply({ error: "חודש לא תקין." }, 400);
  return reply({ saved: await current(me.id, month) });
}

/**
 * Saves my month. `version` is the stored copy the form started from: if another one was saved since
 * (another tab or device), nothing is overwritten and the stored copy is returned instead.
 */
export async function POST(req: NextRequest) {
  const me = await requireProfile();
  if (!me.is_hourly) return reply({ error: "דוח השעות לא מופעל עבורך." }, 403);
  const body = await req.json().catch(() => null);
  const month = body?.month;
  if (!isMonth(month) || !inWindow(month, ilToday().slice(0, 7))) return reply({ error: "אי אפשר לערוך את החודש הזה." }, 400);
  const entries = cleanEntries(body.entries, month);
  if (!entries) return reply({ error: "יש שעה לא תקינה בדוח." }, 400);

  const admin = createAdminClient();
  const values = {
    entries, notes: String(body.notes ?? "").trim().slice(0, 300) || null,
    total_minutes: totalMinutes(entries), updated_at: new Date().toISOString(),
  };
  const { data, error } = body.version
    ? await admin.from("hours_reports").update(values).eq("employee_id", me.id).eq("month", month)
        .eq("updated_at", String(body.version)).in("status", ["draft", "rejected"]).select("*").maybeSingle()
    : await admin.from("hours_reports").insert({ ...values, employee_id: me.id, station_id: me.station_id, month }).select("*").maybeSingle();
  if (data) return reply({ saved: toSaved(data as HoursReport) });
  if (error && error.code !== "23505") return reply({ error: "השמירה נכשלה. נסו שוב." }, 500); // 23505: the month already exists
  return reply({ conflict: true, saved: await current(me.id, month) }, 409);
}
