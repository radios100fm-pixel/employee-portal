"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function createAnnouncement(form: FormData) {
  const me = await requireAdmin();
  const title = String(form.get("title") || "").trim();
  if (!title) return;
  const supabase = await createClient();
  await supabase.from("announcements").insert({
    title,
    body: String(form.get("body") || "").trim(),
    station_id: String(form.get("station_id") || "") || null,
    expires_on: String(form.get("expires_on") || "") || null,
    created_by: me.id,
  });
  revalidatePath("/admin/announcements");
  revalidatePath("/");
}

export async function deleteAnnouncement(form: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.from("announcements").delete().eq("id", String(form.get("id")));
  revalidatePath("/admin/announcements");
  revalidatePath("/");
}
