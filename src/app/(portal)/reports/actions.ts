"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/session";
import { sendMonthlyReports } from "@/lib/report";

export async function sendReportNow(form: FormData) {
  const me = await requireProfile();
  if (!(me.is_finance || me.is_admin)) return;
  const month = String(form.get("month"));
  if (!/^\d{4}-\d{2}$/.test(month)) return;
  await sendMonthlyReports(month, true);
  revalidatePath("/reports");
}
