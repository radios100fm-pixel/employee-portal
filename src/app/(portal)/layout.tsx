import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Icon from "@/components/Icon";
import { requireProfile } from "@/lib/session";
import { stationLogo } from "@/lib/logos";
import { myLegalStatus } from "@/lib/legal";
import { createClient } from "@/lib/supabase/server";
import { BOARD_STATIONS, canViewBoard, ilToday } from "@/lib/shifts";
import { signOut } from "./actions";
import NavLink from "./NavLink";

// Ring colour around each station's logo in the header.
const RING: Record<string, string> = { "100fm": "#facc15", "91fm": "#3b82f6", "891fm": "#c084fc" };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireProfile();
  // Until every published legal document is confirmed (yearly), the portal shows only /legal.
  // Admins can still reach /admin, to fix a document.
  const path = (await headers()).get("x-pathname") ?? "";
  const legalGate = !path.startsWith("/legal") && !(me.is_admin && path.startsWith("/admin"));
  // Replacement board (לוח שיבוצים): its station's staff and managers see it; a badge counts shifts I haven't confirmed.
  const supabase = await createClient();
  const [legal, { data: boardStations }, { count: unseenShifts }, { data: hoursToMe }] = await Promise.all([
    legalGate ? myLegalStatus(me.id) : [],
    supabase.from("stations").select("id, approver_id").in("id", BOARD_STATIONS),
    supabase.from("shift_replacements").select("id", { count: "exact", head: true })
      .eq("replacement_id", me.id).is("seen_at", null).gte("on_date", ilToday()),
    supabase.from("hours_reports").select("status").eq("manager_id", me.id).neq("status", "draft"),
  ]);
  if (legal.some((x) => x.state !== "ok")) redirect("/legal");
  const showBoard = (boardStations ?? []).some((s) => canViewBoard(me, s.id, s.approver_id)) || (unseenShifts ?? 0) > 0;
  // Hours reports: hourly employees, whoever approves them, and finance / admins.
  const hoursPending = (hoursToMe ?? []).filter((r) => r.status === "pending").length;
  const showHours = me.is_hourly || me.is_finance || me.is_admin || (hoursToMe ?? []).length > 0;
  const logo = stationLogo(me.station_id);
  const initials = me.full_name.split(" ").map((w) => w[0]).join("").slice(0, 2);
  return (
    <div className="min-h-screen">
      <header className="bg-gray-900 text-white print:hidden">
        <div className="mx-auto max-w-6xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            {logo ? (
              <span className="logo-wrap" style={{ "--ring": RING[me.station_id] ?? "#f43f5e" } as React.CSSProperties}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logo} alt="" />
              </span>
            ) : (
              <span className="h-[38px] w-[38px] rounded-xl bg-rose-600 flex items-center justify-center">
                <Icon name="radio" />
              </span>
            )}
            <span>
              <span className="block font-extrabold text-lg leading-tight">הקונסולה</span>
              <span className="block text-xs text-gray-400">100FM · 91FM · 89.1FM</span>
            </span>
          </Link>
          <nav className="flex flex-wrap gap-1">
            <NavLink href="/" icon="home">ראשי</NavLink>
            <NavLink href="/dayoff" icon="dayoff">חופשות</NavLink>
            <NavLink href="/finance" icon="finance">מסמכים לכספים</NavLink>
            {showHours && (
              <NavLink href="/hours" icon="clock">
                דוח שעות
                {hoursPending > 0 && <span className="rounded-full bg-amber-400 text-amber-950 text-[11px] font-bold px-1.5 leading-5" aria-label={`${hoursPending} ממתינים לאישור`}>{hoursPending}</span>}
              </NavLink>
            )}
            <NavLink href="/schedule" icon="schedule">לוח שידורים</NavLink>
            {showBoard && (
              <NavLink href="/board" icon="swap">
                לוח שיבוצים
                {!!unseenShifts && <span className="rounded-full bg-amber-400 text-amber-950 text-[11px] font-bold px-1.5 leading-5" aria-label={`${unseenShifts} חדשים`}>{unseenShifts}</span>}
              </NavLink>
            )}
            <NavLink href="/legal" icon="approve">נהלים</NavLink>
            {me.is_finance && <NavLink href="/archive" icon="archive">ארכיון להדפסה</NavLink>}
            {me.is_admin && <NavLink href="/reports" icon="finance">דוח חודשי</NavLink>}
            {me.is_admin && <NavLink href="/admin/employees" icon="users">עובדים</NavLink>}
            {me.is_admin && <NavLink href="/admin/announcements" icon="megaphone">הודעות</NavLink>}
            {me.is_admin && <NavLink href="/admin/stations" icon="radio">תחנות</NavLink>}
            {me.is_admin && <NavLink href="/admin/legal" icon="approve">נהלים ואישורים</NavLink>}
          </nav>
          <div className="flex items-center gap-2">
            <span className="h-9 w-9 rounded-full bg-rose-300 text-rose-900 font-bold text-sm flex items-center justify-center" title={me.full_name}>
              {initials}
            </span>
            <form action={signOut}>
              <button aria-label="יציאה" className="h-10 w-10 flex items-center justify-center rounded-lg text-gray-300 hover:bg-white/10">
                <Icon name="logout" />
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-6 print:p-0 print:max-w-none">{children}</main>
    </div>
  );
}
