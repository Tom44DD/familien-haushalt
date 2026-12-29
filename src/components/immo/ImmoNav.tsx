"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  { href: "/immobilien", label: "Übersicht" },
  { href: "/immobilien/buchungen", label: "Einnahmen & Ausgaben" },
  { href: "/immobilien/neu", label: "Neue Buchung" },
  { href: "/immobilien/auswertung", label: "Auswertung" },
  { href: "/immobilien/wirtschaftlichkeit", label: "Wirtschaftlichkeit" },
];

export function ImmoNav({ userEmail }: { userEmail?: string }) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-20 border-b border-[#242E42] bg-[#0B0F17]/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-400/15 text-sm font-bold text-amber-300">
            WE14
          </div>
          <div>
            <div className="text-base font-semibold tracking-tight text-slate-100">
              Warthaer Str. 14, WE 14
            </div>
            <div className="text-xs text-slate-400">
              {userEmail ? `Owner-Portal · ${userEmail}` : "Owner-Portal"}
            </div>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#242E42] bg-[#111622] p-1">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/immobilien"
                ? pathname === "/immobilien"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-amber-400 text-[#111622]"
                    : "text-slate-300 hover:bg-[#171E2E] hover:text-slate-100"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <Link
            href="/immobilien/login"
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              pathname.startsWith("/immobilien/login")
                ? "bg-amber-400 text-[#111622]"
                : "text-slate-400 hover:bg-[#171E2E] hover:text-slate-200"
            }`}
          >
            Login
          </Link>
        </nav>
      </div>
    </header>
  );
}