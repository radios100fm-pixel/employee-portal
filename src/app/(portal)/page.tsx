import Link from "next/link";
import Icon, { type IconName } from "@/components/Icon";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { onAirNow, fmtTime, israelNow, DAYS, type WeekSchedule } from "@/lib/schedule";
import seed from "@/data/schedule-seed.json";
import type { Announcement, Station } from "@/lib/types";

export const dynamic = "force-dynamic";

const services: { href: string; title: string; text: string; cta: string; icon: IconName; tile: string; ready: boolean }[] = [
  { href: "/dayoff", title: "בקשת חופשה", text: "הגשה עם חתימה ומעקב אחרי האישורים", cta: "לבקשה חדשה", icon: "dayoff", tile: "bg-rose-100 text-rose-600", ready: false },
  { href: "/finance", title: "מסמכים לכספים", text: "טופס 101, אישורי מחלה וימי מילואים", cta: "לשליחת מסמך", icon: "finance", tile: "bg-green-100 text-green-700", ready: false },
  { href: "/schedule", title: "לוח שידורים", text: "הלוח השבועי של 100FM, 91FM ו-89.1FM", cta: "ללוח", icon: "schedule", tile: "bg-indigo-100 text-indigo-700", ready: false },
];

export default async function Home() {
  const me = await requireProfile();
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: announcements }, { data: station }, { data: stations }] = await Promise.all([
    supabase
      .from("announcements")
      .select("*")
      .or(`expires_on.is.null,expires_on.gte.${today}`)
      .order("created_at", { ascending: false })
      .limit(2),
    supabase.from("stations").select("*").eq("id", me.station_id).single(),
    supabase.from("stations").select("*"),
  ]);
  const stationName = new Map(((stations ?? []) as Station[]).map((s) => [s.id, s.name]));

  const week = (seed as Record<string, WeekSchedule>)[me.station_id];
  const show = week ? onAirNow(week) : null;
  const { day, minute } = israelNow();
  const next = week?.[day]?.find((s) => s.start > minute) ?? week?.[DAYS[(DAYS.indexOf(day as (typeof DAYS)[number]) + 1) % 7]]?.[0];
  const progress = show ? Math.min(100, Math.max(0, (((minute - show.start + 1440) % 1440) / show.duration) * 100)) : 0;
  const dateLine = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap gap-4">
        <div className="card flex-[2_1_420px] p-6">
          <div className="text-sm text-gray-500">{dateLine}</div>
          <h1 className="text-3xl font-extrabold mt-0.5">שלום {me.full_name.split(" ")[0]}</h1>
          <div className="text-gray-500">{(station as Station | null)?.name}</div>
        </div>
        {show && (
          <div className="flex-[1_1_300px] rounded-[20px] bg-gray-900 text-white p-6 flex flex-col gap-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-rose-300">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
              </span>
              עכשיו בשידור · {(station as Station | null)?.name}
            </div>
            <div className="text-2xl font-extrabold">{show.name || "ללא שם"}</div>
            {show.host && <div className="text-gray-300">{show.host}</div>}
            <div className="h-1.5 rounded-full bg-gray-700 overflow-hidden">
              <div className="h-full bg-rose-500" style={{ width: `${progress}%` }} />
            </div>
            <div className="flex justify-between text-sm text-gray-400" dir="ltr">
              <span>{fmtTime(show.start)}</span><span>{fmtTime(show.start + show.duration)}</span>
            </div>
            {next && <div className="text-sm text-gray-400">הבא: {next.name} · {fmtTime(next.start)}</div>}
          </div>
        )}
      </section>

      <section className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
        {services.map((s) => {
          const body = (
            <>
              <span className={`h-11 w-11 rounded-2xl flex items-center justify-center ${s.tile}`}><Icon name={s.icon} /></span>
              <span className="text-lg font-bold text-gray-900 mt-1">{s.title}</span>
              <span className="text-sm text-gray-500">{s.text}</span>
              {s.ready
                ? <span className="mt-auto pt-2 text-sm font-semibold text-rose-700">{s.cta} ←</span>
                : <span className="mt-auto pt-2 text-xs text-gray-500">בקרוב</span>}
            </>
          );
          return s.ready ? (
            <Link key={s.href} href={s.href} className="card flex flex-col gap-1.5 min-h-40 hover:border-rose-300 transition">{body}</Link>
          ) : (
            <div key={s.href} className="card flex flex-col gap-1.5 min-h-40 opacity-70">{body}</div>
          );
        })}
      </section>

      {announcements && announcements.length > 0 && (
        <section className="card space-y-3">
          <h2 className="flex items-center gap-2 font-bold text-lg">
            <Icon name="megaphone" className="h-5 w-5 text-amber-600" /> הודעות
          </h2>
          <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(280px,1fr))]">
            {(announcements as Announcement[]).map((a) => (
              <div key={a.id} className="rounded-2xl bg-amber-50 px-4 py-3.5">
                <div className="flex justify-between gap-2">
                  <span className="font-bold">{a.title}</span>
                  <span className="text-xs text-amber-800 bg-amber-100 rounded-full px-2 py-0.5 whitespace-nowrap h-fit">
                    {a.station_id ? stationName.get(a.station_id) : "כל התחנות"}
                  </span>
                </div>
                {a.body && <p className="text-sm text-gray-600 whitespace-pre-line mt-1">{a.body}</p>}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
