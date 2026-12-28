"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/immobilien", label: "Übersicht" },
  { href: "/immobilien/buchungen", label: "Einnahmen & Ausgaben" },
  { href: "/immobilien/neu", label: "Neue Buchung" },
  { href: "/immobilien/auswertung", label: "Auswertung" },
];

export function ImmoNav() {
  const pathname = usePathname();

  return (
    <nav className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1">
      {navItems.map((item) => {
        const active =
          item.href === "/immobilien"
            ? pathname === "/immobilien"
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              active
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
      <Link
        href="/immobilien/login"
        className="rounded-lg px-3 py-1.5 text-xs text-slate-400 transition hover:text-slate-200"
      >
        Login
      </Link>
    </nav>
  );
}