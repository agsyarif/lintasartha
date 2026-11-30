"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Fase 1: Home, Check-in, Accounts. Allocation ditambah di fase 2.
const items = [
  { href: "/", label: "Home" },
  { href: "/check-in", label: "Check-in" },
  { href: "/accounts", label: "Accounts" },
];

export function BottomNav() {
  const path = usePathname();
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <nav
      aria-label="Main menu"
      className="sticky bottom-4 mx-4 mt-auto grid grid-cols-3 gap-1 rounded-full border border-white bg-white/65 p-1.5 text-[11px] font-bold backdrop-blur-[26px] backdrop-saturate-150 shadow-[0_0_0_1px_rgba(17,24,39,.04),0_22px_48px_rgba(10,95,194,.12)]"
    >
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          aria-current={isActive(it.href) ? "page" : undefined}
          className={`flex min-h-[52px] items-center justify-center rounded-full ${
            isActive(it.href) ? "bg-[#E3EFFD] text-[#0A4A99]" : "text-[#4F5866]"
          }`}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
