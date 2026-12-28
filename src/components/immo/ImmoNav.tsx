"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  { href: "/immobilien", label: "Übersicht" },
  { href: "/immobilien/buchungen", label: "Einnahmen & Ausgaben" },
  { href: "/immobilien/neu", label: "Neue Buchung" },
  { href: "/immobilien/auswertung", label: "Auswertung" },
];

export function ImmoNav({ userEmail }: { userEmail?: string }) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-sm font-bold text-emerald-300">
            WE14
          </div>
          <div>
            <div className="text-base font-semibold tracking-tight">
              Warthaer Str. 14, WE 14
            </div>
            <div className="text-xs text-slate-400">
              {userEmail ? `Owner-Portal · ${userEmail}` : "Owner-Portal"}
            </div>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1">
          {NAV_ITEMS.map((item) => {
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
                    ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <Link
            href="/immobilien/login"
            className={`rounded-lg px-3 py-1.5 text-xs transition ${
              pathname.startsWith("/immobilien/login")
                ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Login
          </Link>
        </nav>
      </div>
    </header>
  );
}