"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";

export default function NavLink({ href, icon, children }: { href: string; icon: IconName; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path.startsWith(href);
  return (
    <Link href={href}
      className={`flex items-center gap-1.5 rounded-lg px-3 min-h-10 text-sm font-medium transition ${
        active ? "bg-rose-600 text-white" : "text-gray-300 hover:bg-white/10 hover:text-white"}`}>
      <NavIcon icon={icon} />
      {children}
    </Link>
  );
}

/**
 * The icon turns into a spinner the moment the link is pressed, until the page arrives.
 * (Not a loading.tsx: with one, saving a form that then moves to another page often hung on "שומר...".)
 */
function NavIcon({ icon }: { icon: IconName }) {
  const { pending } = useLinkStatus();
  return pending
    ? <span role="status" aria-label="טוען" className="h-[18px] w-[18px] rounded-full border-2 border-current border-t-transparent animate-spin motion-reduce:animate-none" />
    : <Icon name={icon} className="h-[18px] w-[18px]" />;
}
