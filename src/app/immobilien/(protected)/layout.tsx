import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedImmoSession } from "@/lib/immoAuth";

export const dynamic = "force-dynamic";

const navItems = [
  { href: "/immobilien", label: "Übersicht" },
  { href: "/immobilien/buchungen", label: "Einnahmen & Ausgaben" },
  { href: "/immobilien/neu", label: "Neue Buchung" },
  { href: "/immobilien/auswertung", label: "Auswertung" },
];

export default async function ImmobilienProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    redirect("/immobilien/login");
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.14),transparent_65%)]" />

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
                Owner-Portal · {session.email}
              </div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/immobilien/login"
              className="rounded-lg px-3 py-1.5 text-xs text-slate-400 transition hover:text-slate-200"
            >
              Login
            </Link>
          </nav>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl space-y-8 px-6 py-8">
        {children}
      </main>
    </div>
  );
}