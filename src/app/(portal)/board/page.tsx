import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { israelNow } from "@/lib/schedule";
import { addDays, BOARD_STATIONS, canManageBoard, canViewBoard, ilToday, weekStart, type ShiftReplacement } from "@/lib/shifts";
import type { ShowRow, Station } from "@/lib/types";
import ShiftBoard from "./ShiftBoard";

export const dynamic = "force-dynamic";

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const supabase = await createClient();
  const stationId = BOARD_STATIONS[0];
  const { data: station } = await supabase.from("stations").select("*").eq("id", stationId).single();
  const st = station as Station | null;
  const today = ilToday();
  if (!st) redirect("/");
  if (!canViewBoard(me, stationId, st.approver_id)) {
    // Someone from another station who was asked to cover a show may still see the board.
    const { count } = await supabase.from("shift_replacements").select("id", { count: "exact", head: true })
      .eq("replacement_id", me.id).gte("on_date", today);
    if (!count) redirect("/");
  }

  const offset = sp.week === "next" ? 1 : 0;
  const start = weekStart(offset, today);
  const end = addDays(start, 6);

  const [{ data: shows }, { data: reps }, { data: staff }] = await Promise.all([
    supabase.from("shows").select("*").eq("station_id", stationId).order("day").order("start_min"),
    supabase.from("shift_replacements").select("*").eq("station_id", stationId).gte("on_date", start).lte("on_date", end),
    supabase.from("profiles").select("id, full_name").eq("station_id", stationId).eq("active", true).order("full_name"),
  ]);
  const canManage = canManageBoard(me, stationId, st.approver_id);

  return (
    <ShiftBoard
      key={start}
      stationName={st.name}
      weekStartDate={start}
      offset={offset}
      today={today}
      nowMin={israelNow().minute}
      shows={(shows ?? []) as ShowRow[]}
      replacements={(reps ?? []) as ShiftReplacement[]}
      staff={(staff ?? []) as { id: string; full_name: string }[]}
      canManage={canManage}
      myId={me.id}
    />
  );
}
