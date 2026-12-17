import Link from "next/link";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { onAirNow, fmtTime, type WeekSchedule } from "@/lib/schedule";
import seed from "@/data/schedule-seed.json";
import type { Announcement, Station } from "@/lib/types";

export const dynamic = "force-dynamic";

const services = [
  { href: "/dayoff", title: "בקשת חופשה", text: "הגשת בקשה ומעקב אחרי אישורים", ready: false },
  { href: "/finance", title: "מסמכים לכספים", text: "טופס 101, אישורי מחלה ומילואים", ready: false },
  { href: "/schedule", title: "לוח שידורים", text: "לוח השידורים השבועי של כל תחנה", ready: false },
];

export default async function Home() {
  const me = await requireProfile();
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: announcements }, { data: station }] = await Promise.all([
    supabase
      .from("announcements")
      .select("*")
      .or(`expires_on.is.null,expires_on.gte.${today}`)
      .order("created_at", { ascending: false })
      .limit(me.is_admin ? 10 : 2),
    supabase.from("stations").select("*").eq("id", me.station_id).single(),
  ]);

  const week = (seed as Record<string, WeekSchedule>)[me.station_id];
  const show = week ? onAirNow(week) : null;
  const firstName = me.full_name.split(" ")[0];

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">שלום {firstName}</h1>
          <p className="text-slate-500">{(station as Station | null)?.name}</p>
        </div>
        {show && (
          <div className="card py-3 flex items-center gap-3">
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-rose-600" />
            </span>
            <div className="text-sm">
              <div className="font-semibold">עכשיו בשידור: {show.name || "ללא שם"}</div>
              <div className="text-slate-500">
                {show.host && `${show.host} · `}
                <span dir="ltr">{fmtTime(show.start)}–{fmtTime(show.start + show.duration)}</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {announcements && announcements.length > 0 && (
        <section className="space-y-3">
          {(announcements as Announcement[]).map((a) => (
            <div key={a.id} className="rounded-2xl bg-amber-50 border border-amber-200 p-4">
              <div className="font-semibold">{a.title}</div>
              {a.body && <p className="text-sm text-slate-700 whitespace-pre-line mt-1">{a.body}</p>}
            </div>
          ))}
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        {services.map((s) =>
          s.ready ? (
            <Link key={s.href} href={s.href} className="card hover:border-rose-300 transition">
              <div className="font-semibold text-lg">{s.title}</div>
              <p className="text-sm text-slate-500 mt-1">{s.text}</p>
            </Link>
          ) : (
            <div key={s.href} className="card opacity-60">
              <div className="font-semibold text-lg">{s.title}</div>
              <p className="text-sm text-slate-500 mt-1">{s.text}</p>
              <span className="inline-block mt-3 text-xs bg-slate-100 rounded-full px-2 py-0.5">בקרוב</span>
            </div>
          ),
        )}
      </section>
    </div>
  );
}
