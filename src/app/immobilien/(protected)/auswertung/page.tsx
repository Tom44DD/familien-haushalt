import { redirect } from "next/navigation";
import { getVerifiedImmoSession } from "@/lib/immoAuth";
import { getSupabaseServer } from "@/lib/supabase";
import { ImmoComparisonClient } from "@/components/immo/ImmoComparisonClient";
import type { ImmoJournalRow } from "@/lib/immoExport";

export const dynamic = "force-dynamic";

interface DbRow {
  id: string;
  booking_date: string;
  doc_ref: string | null;
  entry_type: "Einnahme" | "Ausgabe";
  category: string;
  allocatable: boolean | null;
  status: "Bezahlt" | "Offen";
  income_eur: number | string | null;
  expense_eur: number | string | null;
  note: string | null;
  receipt_name: string | null;
}

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const toNum = (v: number | string | null | undefined) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export default async function AuswertungPage() {
  const session = await getVerifiedImmoSession();
  if (!session) {
    redirect("/immobilien/login");
  }

  const supabase = getSupabaseServer();

  const { data, error } = await supabase
    .schema("immo")
    .from("journal_entries")
    .select(
      "id, booking_date, doc_ref, entry_type, category, allocatable, status, income_eur, expense_eur, note, receipt_name"
    )
    .eq("owner_user_id", session.userId)
    .order("booking_date", { ascending: false });

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as DbRow[];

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

  const comparisonRows: ImmoJournalRow[] = rows.map((r) => {
    const isIncome = r.entry_type === "Einnahme";
    const amountCents = isIncome
      ? toCents(toNum(r.income_eur))
      : toCents(toNum(r.expense_eur));

    return {
      id: r.id,
      entry_date: r.booking_date,
      reference: r.doc_ref,
      category: r.category,
      entry_type: isIncome ? "income" : "expense",
      allocatable: Boolean(r.allocatable),
      status: r.status === "Bezahlt" ? "paid" : "open",
      amount_cents: amountCents,
      notes: r.note,
      receipt_name: r.receipt_name,
    };
  });

  return (
    <section className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Auswertung</h1>
        <p className="text-sm text-slate-400">
          Basis für Nebenkostenabrechnung, WG-Cashflow, Jahresvergleich und Steuerunterlagen.
        </p>
      </div>

      <ImmoComparisonClient rows={comparisonRows} />

      <div className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Nach Kategorie</h2>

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