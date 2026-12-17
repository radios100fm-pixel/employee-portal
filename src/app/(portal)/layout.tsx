import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import Icon from "@/components/Icon";
import { requireProfile } from "@/lib/session";
import { signOut } from "./actions";
import NavLink from "./NavLink";

// Ring colour around each station's logo in the header.
const RING: Record<string, string> = { "100fm": "#facc15", "91fm": "#3b82f6", "891fm": "#c084fc" };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireProfile();
  // Station logo: public/logos/<station>.(svg|png|webp). Falls back to the radio icon.
  const logo = ["svg", "png", "webp"]
    .map((ext) => `/logos/${me.station_id}.${ext}`)
    .find((f) => fs.existsSync(path.join(process.cwd(), "public", f)));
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
              <span className="block font-extrabold text-lg leading-tight">פורטל העובדים</span>
              <span className="block text-xs text-gray-400">100FM · 91FM · 89.1FM</span>
            </span>
          </Link>
          <nav className="flex flex-wrap gap-1">
            <NavLink href="/" icon="home">ראשי</NavLink>
            <NavLink href="/dayoff" icon="dayoff">חופשות</NavLink>
            {me.is_admin && <NavLink href="/admin/employees" icon="users">עובדים</NavLink>}
            {me.is_admin && <NavLink href="/admin/announcements" icon="megaphone">הודעות</NavLink>}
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
      <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
