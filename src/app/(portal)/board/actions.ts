"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { mailShift } from "@/lib/shift-mail";
import { addDays, canManageBoard, dayOfWeek, ilToday, weekStart, type ShiftReplacement } from "@/lib/shifts";
import type { ShowRow } from "@/lib/types";

export type BoardResult = { ok: true; row: ShiftReplacement | null } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Loads the show and checks the date and the caller's permission. */
async function prepare(showId: string, date: string) {
  const me = await requireProfile();
  if (!DATE.test(date)) return { error: "תאריך לא תקין." } as const;
  const admin = createAdminClient();
  const { data: show } = await admin.from("shows").select("*").eq("id", showId).single();
  if (!show) return { error: "התוכנית לא נמצאה." } as const;
  const s = show as ShowRow;
  const { data: station } = await admin.from("stations").select("approver_id").eq("id", s.station_id).single();
  if (!canManageBoard(me, s.station_id, station?.approver_id ?? null)) return { error: "אין לך הרשאה לשבץ בלוח הזה." } as const;
  if (dayOfWeek(date) !== s.day) return { error: "התאריך לא מתאים ליום של התוכנית." } as const;
  const today = ilToday();
  if (date < today || date > addDays(weekStart(1, today), 6)) return { error: "אפשר לשבץ רק בשבוע הנוכחי ובשבוע הבא." } as const;
  return { me, show: s } as const;
}

/** Sets who covers a show on a date: an employee (notified) or a free-text name. */
export async function setReplacement(input: { showId: string; date: string; replacementId?: string; name?: string; note?: string }): Promise<BoardResult> {
  const p = await prepare(input.showId, input.date);
  if ("error" in p) return { ok: false, error: p.error! };
  const { me, show } = p;
  const admin = createAdminClient();

  let replacementId: string | null = null;
  let name = String(input.name ?? "").trim().slice(0, 80);
  if (input.replacementId) {
    const { data: person } = await admin.from("profiles").select("id, full_name, active").eq("id", input.replacementId).single();
    if (!person?.active) return { ok: false, error: "העובד/ת לא נמצא/ה." };
    replacementId = person.id;
    name = person.full_name;
  }
  if (!name) return { ok: false, error: "יש לבחור מחליף/ה." };

  const supabase = await createClient();
  const { data: before } = await supabase.from("shift_replacements").select("*")
    .eq("show_id", show.id).eq("on_date", input.date).maybeSingle();
  const prev = before as ShiftReplacement | null;
  const samePerson = prev && prev.replacement_id === replacementId && (replacementId || prev.replacement_name === name);

  const row = {
    station_id: show.station_id,
    show_id: show.id,
    on_date: input.date,
    start_min: show.start_min,
    duration_min: show.duration_min,
    show_name: show.name,
    original_host: show.host,
    replacement_id: replacementId,
    replacement_name: name,
    note: String(input.note ?? "").trim().slice(0, 300) || null,
    created_by: me.id,
    updated_at: new Date().toISOString(),
    // A new person has to confirm again and gets a fresh reminder.
    ...(samePerson ? {} : { seen_at: null, reminded_at: null }),
  };
  const { data, error } = await supabase.from("shift_replacements").upsert(row, { onConflict: "show_id,on_date" }).select("*").single();
  if (error || !data) return { ok: false, error: "השמירה נכשלה." };
  const saved = data as ShiftReplacement;

  if (!samePerson) {
    await mailShift("assigned", saved);
    if (prev?.replacement_id && prev.replacement_id !== replacementId) await mailShift("cancelled", prev);
  }
  revalidatePath("/board");
  revalidatePath("/");
  return { ok: true, row: saved };
}

/** Back to the original DJ from the schedule. */
export async function clearReplacement(showId: string, date: string): Promise<BoardResult> {
  const p = await prepare(showId, date);
  if ("error" in p) return { ok: false, error: p.error! };
  const supabase = await createClient();
  const { data } = await supabase.from("shift_replacements").delete().eq("show_id", showId).eq("on_date", date).select("*");
  const removed = (data ?? [])[0] as ShiftReplacement | undefined;
  if (removed?.replacement_id) await mailShift("cancelled", removed);
  revalidatePath("/board");
  revalidatePath("/");
  return { ok: true, row: null };
}

/** The replacement confirms they saw it ("קיבלתי"). */
export async function acknowledgeShift(id: string): Promise<{ ok: boolean }> {
  const me = await requireProfile();
  const { error } = await createAdminClient().from("shift_replacements")
    .update({ seen_at: new Date().toISOString() }).eq("id", id).eq("replacement_id", me.id);
  revalidatePath("/board");
  revalidatePath("/");
  return { ok: !error };
}
