"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/session";
import { sendMonthlyHours } from "@/lib/hours-flow";
import { sendAbsenceReports } from "@/lib/report";

export async function sendReportNow(form: FormData) {
  const me = await requireProfile();
  if (!me.is_admin) return;
  const month = String(form.get("month"));
  if (!/^\d{4}-\d{2}$/.test(month)) return;
  const group = String(form.get("group") ?? "");
  if (!group) return;
  await sendAbsenceReports(month, true, group);
  await sendMonthlyHours(month, true, group);
  revalidatePath("/reports");
}
