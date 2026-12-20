import Link from "next/link";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { stationLogo } from "@/lib/logos";
import { DAYS, israelNow } from "@/lib/schedule";
import type { ShowRow, Station } from "@/lib/types";
import ScheduleEditor from "./ScheduleEditor";

export const dynamic = "force-dynamic";

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ station?: string }> }) {
  const me = await requireProfile();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: stations } = await supabase.from("stations").select("*").order("sort");
  const st = (stations ?? []) as Station[];
  const stationId = st.some((s) => s.id === sp.station) ? sp.station! : me.station_id;
  const { data: shows } = await supabase.from("shows").select("*").eq("station_id", stationId).order("day").order("start_min");
  const canEdit = me.is_admin || me.schedule_editor_stations.includes(stationId);
  const { day, minute } = israelNow();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">לוח שידורים</h1>
          <p className="text-sm text-gray-500">
            {canEdit
              ? "גררו תוכנית כדי להזיז אותה, גם ליום אחר. גררו את הפס התחתון כדי להאריך או לקצר. לחיצה על משבצת ריקה מוסיפה תוכנית."
              : "הלוח השבועי הקבוע. לחיצה על תוכנית מציגה את הפרטים."}
            {me.is_admin && <> <Link href="/admin/stations" className="text-rose-700 hover:underline">ניהול הרשאות עריכה</Link></>}
          </p>
        </div>
        <nav className="flex gap-1 rounded-xl bg-gray-200 p-1">
          {st.map((s) => {
            const logo = stationLogo(s.id);
            return (
              <Link key={s.id} href={`/schedule?station=${s.id}`}
                className={`flex items-center gap-1.5 rounded-lg px-3 min-h-9 text-sm ${s.id === stationId ? "bg-white font-semibold shadow-sm" : "text-gray-600"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {logo && <img src={logo} alt="" className="h-5 w-5 object-contain" />}
                {s.name}
              </Link>
            );
          })}
        </nav>
      </div>
      <ScheduleEditor
        key={stationId}
        stationId={stationId}
        initial={(shows ?? []) as ShowRow[]}
        canEdit={canEdit}
        today={DAYS.indexOf(day as (typeof DAYS)[number])}
        nowMin={minute}
      />
    </div>
  );
}
