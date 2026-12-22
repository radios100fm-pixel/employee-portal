"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

function readForm(form: FormData) {
  const manager = String(form.get("manager_id") || "");
  return {
    full_name: String(form.get("full_name") || "").trim(),
    email: String(form.get("email") || "").trim().toLowerCase(),
    phone: String(form.get("phone") || "").trim() || null,
    birthday: /^\d{4}-\d{2}-\d{2}$/.test(String(form.get("birthday") || "")) ? String(form.get("birthday")) : null,
    station_id: String(form.get("station_id") || ""),
    manager_id: manager || null,
    is_senior: form.get("is_senior") === "on",
    is_ceo: form.get("is_ceo") === "on",
    is_admin: form.get("is_admin") === "on",
    is_finance: form.get("is_finance") === "on",
    is_hourly: form.get("is_hourly") === "on",
    schedule_editor_stations: form.getAll("schedule_editor_stations").map(String),
    active: form.get("active_present") ? form.get("active") === "on" : true,
  };
}

export type FormState = { error?: string };

export async function createEmployee(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const data = readForm(form);
  if (!data.full_name || !data.email || !data.station_id) return { error: "יש למלא שם, מייל ותחנה." };

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({ email: data.email, email_confirm: true });
  if (error || !created.user) {
    return { error: error?.message.includes("already") ? "כבר קיים משתמש עם המייל הזה." : "יצירת המשתמש נכשלה." };
  }
  const { error: pErr } = await admin.from("profiles").insert({ id: created.user.id, ...data });
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: pErr.message.includes("profiles_one_ceo") ? "כבר מוגדר מנכ״ל אחר." : "שמירת העובד נכשלה." };
  }
  revalidatePath("/admin/employees");
  redirect("/admin/employees");
}

export async function updateEmployee(id: string, _: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const data = readForm(form);
  if (!data.full_name || !data.email || !data.station_id) return { error: "יש למלא שם, מייל ותחנה." };
  if (data.manager_id === id) return { error: "עובד לא יכול להיות המנהל של עצמו." };

  const admin = createAdminClient();
  const { data: current } = await admin.from("profiles").select("email").eq("id", id).single();
  if (current && current.email !== data.email) {
    const { error } = await admin.auth.admin.updateUserById(id, { email: data.email, email_confirm: true });
    if (error) return { error: "עדכון המייל נכשל." };
  }
  const { error } = await admin.from("profiles").update(data).eq("id", id);
  if (error) return { error: error.message.includes("profiles_one_ceo") ? "כבר מוגדר מנכ״ל אחר." : "השמירה נכשלה." };
  // A disabled employee is signed out everywhere.
  if (!data.active) await admin.auth.admin.signOut(id).catch(() => {});
  revalidatePath("/admin/employees");
  redirect("/admin/employees");
}
