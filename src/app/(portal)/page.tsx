import Link from "next/link";
import Icon, { type IconName } from "@/components/Icon";
import BirthdayBanner from "@/components/BirthdayBanner";
import { isBirthdayToday } from "@/lib/birthday";
import AckShiftButton from "@/components/AckShiftButton";
import { dateLabel, ilToday, shiftTime, type ShiftReplacement } from "@/lib/shifts";
import { requireProfile } from "@/lib/session";
import { myLegalStatus } from "@/lib/legal";
import { createClient } from "@/lib/supabase/server";
import { onAirNow, fmtTime, israelNow, DAYS, type WeekSchedule } from "@/lib/schedule";
import type { Announcement, Profile, ShowRow, Station } from "@/lib/types";

export const dynamic = "force-dynamic";

const services: { href: string; title: string; text: string; cta: string; icon: IconName; tile: string; ready: boolean }[] = [
  { href: "/dayoff", title: "בקשת חופשה", text: "הגשה עם חתימה ומעקב אחרי האישורים", cta: "לבקשה חדשה", icon: "dayoff", tile: "bg-rose-100 text-rose-600", ready: true },
  { href: "/finance", title: "מסמכים לכספים", text: "טופס 101, אישורי מחלה וימי מילואים", cta: "לשליחת מסמך", icon: "finance", tile: "bg-green-100 text-green-700", ready: true },
  { href: "/schedule", title: "לוח שידורים", text: "הלוח השבועי של 100FM, 91FM ו-89.1FM", cta: "ללוח", icon: "schedule", tile: "bg-indigo-100 text-indigo-700", ready: true },
];

const hoursService: (typeof services)[number] = {
  href: "/hours", title: "דוח שעות", text: "מילוי שעות העבודה החודשיות ושליחה לאישור", cta: "לדוח החודש", icon: "clock", tile: "bg-amber-100 text-amber-700", ready: true,
};

export default async function Home() {
  const me = await requireProfile();
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: announcements }, { data: station }, { data: stations }, { data: showRows }, { data: colleagues }, { data: myShiftRows }, legal] = await Promise.all([
    supabase
      .from("announcements")
      .select("*")
      .or(`expires_on.is.null,expires_on.gte.${today}`)
      .order("created_at", { ascending: false })
      .limit(2),
    supabase.from("stations").select("*").eq("id", me.station_id).single(),
    supabase.from("stations").select("*"),
    supabase.from("shows").select("*").eq("station_id", me.station_id),
    supabase.from("profiles").select("id, full_name, birthday").eq("station_id", me.station_id).eq("active", true).not("birthday", "is", null),
    supabase.from("shift_replacements").select("*").eq("replacement_id", me.id).gte("on_date", ilToday())
      .order("on_date").order("start_min").limit(6),
    myLegalStatus(me.id),
  ]);
  const toRead = legal.filter((x) => x.state !== "ok").length;
  const myBirthday = isBirthdayToday(me.birthday);
  const celebrating = ((colleagues ?? []) as Pick<Profile, "id" | "full_name" | "birthday">[])
    .filter((p) => p.id !== me.id && isBirthdayToday(p.birthday));
  const stationName = new Map(((stations ?? []) as Station[]).map((s) => [s.id, s.name]));

  const week: WeekSchedule = Object.fromEntries(DAYS.map((d) => [d, [] as WeekSchedule[string]]));
  for (const r of (showRows ?? []) as ShowRow[]) week[DAYS[r.day]].push({ start: r.start_min, duration: r.duration_min, name: r.name, host: r.host });
  for (const d of DAYS) week[d].sort((a, b) => a.start - b.start);
  const show = week ? onAirNow(week) : null;
  const { day, minute } = israelNow();
  const next = week?.[day]?.find((s) => s.start > minute) ?? week?.[DAYS[(DAYS.indexOf(day as (typeof DAYS)[number]) + 1) % 7]]?.[0];
  const progress = show ? Math.min(100, Math.max(0, (((minute - show.start + 1440) % 1440) / show.duration) * 100)) : 0;
  const todayIl = ilToday();
  const myShifts = ((myShiftRows ?? []) as ShiftReplacement[])
    .filter((r) => r.on_date > todayIl || r.start_min + r.duration_min > minute);
  const dateLine = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <div className="space-y-5">
      {myBirthday && <BirthdayBanner firstName={me.full_name.split(" ")[0]} />}
      {celebrating.length > 0 && (
        <section className="flex items-center gap-3 rounded-2xl border border-pink-200 bg-pink-50 px-4 py-3">
          <svg viewBox="0 0 24 24" className="h-6 w-6 flex-none text-pink-600" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 16c2 1.5 4 1.5 7 0s5-1.5 7 0M12 12V8M12 5.5c.8-.8.8-1.7 0-2.5-.8.8-.8 1.7 0 2.5Z" />
          </svg>
          <span>
            היום חוגגים יום הולדת: <b>{celebrating.map((p) => p.full_name).join(", ")}</b>. אל תשכחו לאחל מזל טוב!
          </span>
        </section>
      )}
      {myShifts.length > 0 && (
        <section className="rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3.5 space-y-2">
          <h2 className="flex items-center gap-2 font-bold text-lg text-amber-950">
            <Icon name="swap" className="h-5 w-5" /> את/ה נדרש/ת לשידור
          </h2>
          <ul className="space-y-2">
            {myShifts.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-white px-3 py-2">
                <span className="font-semibold">{dateLabel(r.on_date)}{r.on_date === todayIl && " (היום)"}</span>
                <span dir="ltr" className="text-sm text-gray-600">{shiftTime(r)}</span>
                <span className="font-bold">{r.show_name}</span>
                {r.original_host && <span className="text-sm text-gray-500">במקום {r.original_host}</span>}
                {r.note && <span className="text-sm text-gray-500">· {r.note}</span>}
                <span className="ms-auto">
                  {r.seen_at ? <span className="text-sm text-green-700">✓ אישרת</span> : <AckShiftButton id={r.id} />}
                </span>
              </li>
            ))}
          </ul>
          <Link href="/board" className="text-sm font-semibold text-amber-900 hover:underline">ללוח השיבוצים ←</Link>
        </section>
      )}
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

      <section className="card p-6 space-y-4">
        <div>
          <div className="text-sm text-gray-500">{dateLine}</div>
          <h1 className="text-3xl font-extrabold mt-0.5">שלום {me.full_name.split(" ")[0]}</h1>
          <div className="text-gray-500">{(station as Station | null)?.name}</div>
        </div>
        {show && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl bg-gray-900 text-white px-3 py-2 text-sm">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
            </span>
            <span className="font-semibold text-rose-300">בשידור</span>
            <span className="font-bold">{show.name || "ללא שם"}</span>
            {show.host && <span className="text-gray-300">{show.host}</span>}
            <span className="flex-[1_1_60px] h-1 rounded-full bg-gray-700 overflow-hidden">
              <span className="block h-full bg-rose-500" style={{ width: `${progress}%` }} />
            </span>
            <span className="text-gray-400" dir="ltr">{fmtTime(show.start)}–{fmtTime(show.start + show.duration)}</span>
            {next && <span className="text-gray-400">· הבא: {next.name} {fmtTime(next.start)}</span>}
          </div>
        )}
      </section>

      {toRead > 0 && (
        <Link href="/legal" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[20px] border border-sky-200 bg-sky-50 px-5 py-4 hover:border-sky-300 transition">
          <span className="h-11 w-11 flex-none rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center"><Icon name="book" /></span>
          <span className="flex-[1_1_220px]">
            <span className="block font-bold text-sky-950">{toRead === 1 ? "מסמך אחד מחכה לקריאה שלך" : `${toRead} מסמכים מחכים לקריאה שלך`}</span>
            <span className="block text-sm text-sky-900/80">נהלים וזכויות עובדים. בקצב שלך, אפשר אחד בכל פעם.</span>
          </span>
          <span className="text-sm font-semibold text-sky-800">לקריאה ←</span>
        </Link>
      )}

      <section className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
        {(me.is_hourly ? [hoursService, ...services] : services).map((s) => {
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

    </div>
  );
}
