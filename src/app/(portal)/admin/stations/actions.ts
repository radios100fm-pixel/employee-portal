"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

const done = () => { revalidatePath("/admin/stations"); revalidatePath("/schedule"); revalidatePath("/dayoff"); };

export async function saveApprovalRule(form: FormData) {
  await requireAdmin();
  const id = String(form.get("station_id"));
  const mode = String(form.get("approval_mode"));
  if (!["chain", "none", "single"].includes(mode)) return;
  const approver = String(form.get("approver_id") || "") || null;
  await createAdminClient().from("stations").update({ approval_mode: mode, approver_id: mode === "single" ? approver : null }).eq("id", id);
  done();
}

export async function addRecipient(form: FormData) {
  await requireAdmin();
  const group = String(form.get("finance_group"));
  const email = String(form.get("email") || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
  await createAdminClient().from("finance_recipients").upsert({ finance_group: group, email });
  done();
}

export async function removeRecipient(form: FormData) {
  await requireAdmin();
  await createAdminClient().from("finance_recipients").delete()
    .eq("finance_group", String(form.get("finance_group"))).eq("email", String(form.get("email")));
  done();
}

/** Give or take a person's permission to edit one station's schedule. */
export async function setScheduleEditor(form: FormData) {
  await requireAdmin();
  const station = String(form.get("station_id"));
  const userId = String(form.get("user_id") || "");
  const grant = form.get("grant") === "1";
  if (!userId) return;
  const admin = createAdminClient();
  const { data } = await admin.from("profiles").select("schedule_editor_stations").eq("id", userId).single();
  if (!data) return;
  const set = new Set<string>(data.schedule_editor_stations ?? []);
  if (grant) set.add(station); else set.delete(station);
  await admin.from("profiles").update({ schedule_editor_stations: [...set] }).eq("id", userId);
  done();
}
