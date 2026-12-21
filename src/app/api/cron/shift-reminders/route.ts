import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { mailShift } from "@/lib/shift-mail";
import { addDays, ilToday, type ShiftReplacement } from "@/lib/shifts";

// Runs daily in the evening (vercel.json): reminds each replacement of tomorrow's shifts by email, once.
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const tomorrow = addDays(ilToday(), 1);
  const admin = createAdminClient();
  const { data } = await admin.from("shift_replacements").select("*")
    .eq("on_date", tomorrow).not("replacement_id", "is", null).is("reminded_at", null);
  let sent = 0;
  for (const r of (data ?? []) as ShiftReplacement[]) {
    if (await mailShift("reminder", r)) sent++;
    await admin.from("shift_replacements").update({ reminded_at: new Date().toISOString() }).eq("id", r.id);
  }
  return NextResponse.json({ date: tomorrow, found: data?.length ?? 0, sent });
}
