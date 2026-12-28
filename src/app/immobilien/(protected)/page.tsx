import Link from "next/link";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface Row {
  id: string;
  booking_date: string;
  doc_ref: string;
  entry_type: "Einnahme" | "Ausgabe";
  category: string;
  income_eur: number | string | null;
  expense_eur: number | string | null;
  status: "Bezahlt" | "Offen";
}

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const num = (v: number | string | null | undefined) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export default async function ImmobilienOverviewPage() {
  const session = await getVerifiedImmoSession();
  const supabase = getSupabaseServer();

  const { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select("id, booking_date, doc_ref, entry_type, category, income_eur, expense_eur, status")
    .eq("owner_user_id", session!.userId)
    .order("booking_date", { ascending: false });

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Row[];
  const income = rows.reduce((s, r) => s + num(r.income_eur), 0);
  const expense = rows.reduce((s, r) => s + num(r.expense_eur), 0);
  const balance = income - expense;
  const openRows = rows.filter((r) => r.status === "Offen");
  const openSum = openRows.reduce((s, r) => s + Math.max(num(r.income_eur), num(r.expense_eur)), 0);
  const ratio = income > 0 ? Math.min(100, Math.round((expense / income) * 100)) : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Finanz-Cockpit</h1>
          <p className="text-sm text-slate-400">
            Aktueller Stand über {rows.length} Buchungen · Kostenquote {ratio}%
          </p>
        </div>
        <div className="flex gap-2.5">
          <Link
            href="/immobilien/buchungen"
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Journal öffnen
          </Link>
          <Link
            href="/immobilien/neu"
            className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            + Buchung
          </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="text-xs uppercase tracking-wider text-slate-400">Einnahmen</div>
          <div className="mt-2 text-2xl font-semibold text-emerald-400 tabular-nums">
            {eur.format(income)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="text-xs uppercase tracking-wider text-slate-400">Ausgaben</div>
          <div className="mt-2 text-2xl font-semibold text-rose-400 tabular-nums">
            {eur.format(expense)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="text-xs uppercase tracking-wider text-slate-400">Saldo</div>
          <div
            className={`mt-2 text-2xl font-semibold tabular-nums ${
              balance >= 0 ? "text-slate-100" : "text-amber-400"
            }`}
          >
            {eur.format(balance)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="text-xs uppercase tracking-wider text-slate-400">Offene Posten</div>
          <div className="mt-2 text-2xl font-semibold text-amber-300 tabular-nums">
            {openRows.length} · {eur.format(openSum)}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
          <span>Ausgaben im Verhältnis zu Einnahmen</span>
          <span className="tabular-nums">{ratio}%</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-400"
            style={{ width: `${ratio}%` }}
          />
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-sm font-semibold">Letzte Buchungen</h2>
          <Link href="/immobilien/buchungen" className="text-xs text-emerald-400 hover:underline">
            Alle anzeigen
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-5 py-3">Datum</th>
                <th className="px-5 py-3">Beleg</th>
                <th className="px-5 py-3">Kategorie</th>
                <th className="px-5 py-3 text-right">Betrag</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {rows.slice(0, 6).map((r) => {
                const amt = r.entry_type === "Einnahme" ? num(r.income_eur) : num(r.expense_eur);
                return (
                  <tr key={r.id} className="hover:bg-slate-800/40">
                    <td className="px-5 py-3 whitespace-nowrap">{r.booking_date}</td>
                    <td className="px-5 py-3">{r.doc_ref}</td>
                    <td className="px-5 py-3 text-slate-300">{r.category}</td>
                    <td
                      className={`px-5 py-3 text-right font-medium whitespace-nowrap ${
                        r.entry_type === "Einnahme" ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {r.entry_type === "Einnahme" ? "+" : "-"}
                      {eur.format(amt)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs ${
                          r.status === "Bezahlt"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                    Noch keine Einträge vorhanden.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}