import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface Row {
  category: string;
  allocatable: boolean | null;
  income_eur: number | string | null;
  expense_eur: number | string | null;
}

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const toNum = (v: number | string | null | undefined) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

export default async function AuswertungPage() {
  const session = await getVerifiedImmoSession();
  const supabase = getSupabaseServer();

  const { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select("category, allocatable, income_eur, expense_eur")
    .eq("owner_user_id", session!.userId);

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Row[];
  const byCategory = new Map<
    string,
    { income: number; expense: number; allocatableExpense: number }
  >();

  for (const r of rows) {
    const cur = byCategory.get(r.category) ?? {
      income: 0,
      expense: 0,
      allocatableExpense: 0,
    };
    const inc = toNum(r.income_eur);
    const exp = toNum(r.expense_eur);
    cur.income += inc;
    cur.expense += exp;
    if (r.allocatable) cur.allocatableExpense += exp;
    byCategory.set(r.category, cur);
  }

  const entries = [...byCategory.entries()].sort(
    (a, b) => b[1].income + b[1].expense - (a[1].income + a[1].expense)
  );
  const maxVolume = Math.max(
    1,
    ...entries.map(([, v]) => Math.max(v.income, v.expense))
  );

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Auswertung nach Kategorie</h1>
        <p className="text-sm text-slate-400">
          Basis für Nebenkostenabrechnung, WG-Cashflow und Steuerunterlagen.
        </p>
      </div>

      <div className="space-y-3">
        {entries.map(([category, v]) => (
          <div
            key={category}
            className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-slate-100">{category}</span>
              <div className="flex gap-4 tabular-nums">
                <span className="text-emerald-400">+{eur.format(v.income)}</span>
                <span className="text-rose-400">-{eur.format(v.expense)}</span>
                <span className="text-slate-300">
                  Saldo: {eur.format(v.income - v.expense)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-400/80"
                  style={{ width: `${Math.round((v.income / maxVolume) * 100)}%` }}
                />
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-rose-400/80"
                  style={{ width: `${Math.round((v.expense / maxVolume) * 100)}%` }}
                />
              </div>
            </div>

            {v.allocatableExpense > 0 && (
              <div className="text-xs text-sky-300 tabular-nums">
                Davon umlagefähig: {eur.format(v.allocatableExpense)}
              </div>
            )}
          </div>
        ))}
        {entries.length === 0 && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            Noch keine Daten für die Auswertung vorhanden.
          </div>
        )}
      </div>
    </section>
  );
}