"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { ShowRow } from "@/lib/types";

export type SaveResult = { ok: true; show: ShowRow } | { ok: false; error: string };

const COLOR = /^#[0-9a-f]{6}$/i;

/** Create (no id) or update a show. Rejects overlaps with other shows on the same day. */
export async function saveShow(input: Omit<ShowRow, "id"> & { id?: string }): Promise<SaveResult> {
  const me = await requireProfile();
  if (!me.is_admin && !me.schedule_editor_stations.includes(input.station_id)) return { ok: false, error: "אין לך הרשאה לערוך את הלוח הזה." };

  const s = {
    station_id: input.station_id,
    day: Math.trunc(input.day),
    start_min: Math.trunc(input.start_min),
    duration_min: Math.trunc(input.duration_min),
    name: String(input.name || "").trim().slice(0, 80),
    host: String(input.host || "").trim().slice(0, 120),
    color: COLOR.test(input.color) ? input.color : "#e11d48",
  };
  if (!s.name) return { ok: false, error: "יש לתת שם לתוכנית." };
  if (s.day < 0 || s.day > 6 || s.start_min < 0 || s.duration_min < 15 || s.start_min + s.duration_min > 1440) {
    return { ok: false, error: "שעה לא תקינה." };
  }

  const supabase = await createClient();
  const { data: sameDay } = await supabase.from("shows").select("id, start_min, duration_min, name")
    .eq("station_id", s.station_id).eq("day", s.day);
  const clash = (sameDay ?? []).find((o) => o.id !== input.id && o.start_min < s.start_min + s.duration_min && s.start_min < o.start_min + o.duration_min);
  if (clash) return { ok: false, error: `חופף לתוכנית "${clash.name}".` };

  const row = { ...s, updated_by: me.id, updated_at: new Date().toISOString() };
  const { data, error } = input.id
    ? await supabase.from("shows").update(row).eq("id", input.id).select("*").single()
    : await supabase.from("shows").insert(row).select("*").single();
  if (error || !data) return { ok: false, error: "השמירה נכשלה." };
  revalidatePath("/");
  return { ok: true, show: data as ShowRow };
}

export async function deleteShow(id: string): Promise<{ ok: boolean }> {
  await requireProfile();
  const supabase = await createClient();
  const { error } = await supabase.from("shows").delete().eq("id", id); // row level security checks the editor
  revalidatePath("/");
  return { ok: !error };
}
