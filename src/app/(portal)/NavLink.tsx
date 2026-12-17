"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";

export default function NavLink({ href, icon, children }: { href: string; icon: IconName; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path.startsWith(href);
  return (
    <Link href={href}
      className={`flex items-center gap-1.5 rounded-lg px-3 min-h-10 text-sm font-medium transition ${
        active ? "bg-rose-600 text-white" : "text-gray-300 hover:bg-white/10 hover:text-white"}`}>
      <Icon name={icon} className="h-[18px] w-[18px]" />
      {children}
    </Link>
  );
}
