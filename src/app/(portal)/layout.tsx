import Link from "next/link";
import { requireProfile } from "@/lib/session";
import { signOut } from "./actions";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireProfile();
  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-slate-200">
        <div className="mx-auto max-w-5xl px-4 h-14 flex items-center justify-between gap-4">
          <Link href="/" className="font-bold text-lg text-rose-600">פורטל העובדים</Link>
          <nav className="flex items-center gap-4 text-sm">
            {me.is_admin && <Link href="/admin/employees" className="hover:text-rose-600">עובדים</Link>}
            {me.is_admin && <Link href="/admin/announcements" className="hover:text-rose-600">הודעות</Link>}
            <form action={signOut}>
              <button className="text-slate-500 hover:text-slate-900">יציאה</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4">{children}</main>
    </div>
  );
}
