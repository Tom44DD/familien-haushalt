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
  unit: string | null;
  income_eur: number | string | null;
  expense_eur: number | string | null;
  allocatable: boolean | null;
  status: "Bezahlt" | "Offen";
  receipt_path: string | null;
  receipt_name: string | null;
}

interface EconomicsRow {
  remaining_debt_eur: number | string | null;
  active_monthly_payment_eur: number | string | null;
  operating_net_eur: number | string | null;
  net_equity_value_eur: number | string | null;
  annual_afa_estimate_eur: number | string | null;
}

interface Vorgang {
  key: string;
  label: string;
  bookingDate: string;
  unit: string;
  count: number;
  income: number;
  expense: number;
  net: number;
  openCount: number;
  hasAnyReceipt: boolean;
  categories: string[];
}

const ACQUISITION_CATEGORIES = new Set([
  "Grundbuchkosten",
  "Notarkosten",
  "Steuern",
]);

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const eurShort = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});
const deDate = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const num = (v: number | string | null | undefined) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

function formatGermanDate(iso: string): string {
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return deDate.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function formatMonthLabel(ym: string | null): string {
  if (!ym) return "–";
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  return `${m[2]}.${m[1]}`;
}

function deriveGroup(row: Row): { key: string; label: string } {
  const ref = row.doc_ref.trim().toUpperCase();
  const unit = (row.unit ?? "WE 14 Gesamt").trim().toUpperCase();
  const abr = ref.match(/^(ABR-\d{4}-\d{2})/);
  if (abr) return { key: `${abr[1]}::${unit}`, label: abr[1] };
  return { key: `SINGLE::${row.id}`, label: row.doc_ref };
}

export default async function ImmobilienOverviewPage() {
  const session = await getVerifiedImmoSession();
  const supabase = getSupabaseServer();

  const [journalRes, economicsRes] = await Promise.all([
    supabase
      .schema("immo")
      .from("journal_entries")
      .select(
        "id, booking_date, doc_ref, entry_type, category, unit, income_eur, expense_eur, allocatable, status, receipt_path, receipt_name"
      )
      .eq("owner_user_id", session!.userId)
      .order("booking_date", { ascending: false }),
    supabase
      .schema("immo")
      .from("v_property_economics")
      .select(
        "remaining_debt_eur, active_monthly_payment_eur, operating_net_eur, net_equity_value_eur, annual_afa_estimate_eur"
      )
      .eq("owner_user_id", session!.userId)
      .limit(1),
  ]);

  if (journalRes.error) throw new Error(journalRes.error.message);

  const econ = (economicsRes.data?.[0] ?? null) as EconomicsRow | null;
  const rows = (journalRes.data ?? []) as Row[];
  const income = rows.reduce((s, r) => s + num(r.income_eur), 0);
  const runningExpense = rows
    .filter((r) => r.entry_type === "Ausgabe" && !ACQUISITION_CATEGORIES.has(r.category))
    .reduce((s, r) => s + num(r.expense_eur), 0);
  const acquisitionExpense = rows
    .filter((r) => r.entry_type === "Ausgabe" && ACQUISITION_CATEGORIES.has(r.category))
    .reduce((s, r) => s + num(r.expense_eur), 0);
  const allocatableExpense = rows
    .filter((r) => r.entry_type === "Ausgabe" && Boolean(r.allocatable))
    .reduce((s, r) => s + num(r.expense_eur), 0);

  const months = Array.from(new Set(rows.map((r) => r.booking_date.slice(0, 7))))
    .sort()
    .reverse();
  const latestMonth = months[0] ?? null;
  const prevMonth = months[1] ?? null;

  const monthNet = (ym: string | null) => {
    if (!ym) return 0;
    return rows
      .filter((r) => r.booking_date.startsWith(ym))
      .reduce((s, r) => s + num(r.income_eur) - num(r.expense_eur), 0);
  };

  const currentMonthNet = monthNet(latestMonth);
  const previousMonthNet = monthNet(prevMonth);

  const openRows = rows.filter((r) => r.status === "Offen");
  const openSum = openRows.reduce((s, r) => s + num(r.expense_eur), 0);
  const runningRatio =
    income > 0 ? Math.min(100, Math.round((runningExpense / income) * 100)) : 0;

  const groupMap = new Map<string, Vorgang>();
  for (const r of rows) {
    const { key, label } = deriveGroup(r);
    const inc = num(r.income_eur);
    const exp = num(r.expense_eur);
    const hasRec = Boolean(r.receipt_path || r.receipt_name);
    const existing = groupMap.get(key);
    if (!existing) {
      groupMap.set(key, {
        key,
        label,
        bookingDate: r.booking_date,
        unit: r.unit ?? "WE 14 Gesamt",
        count: 1,
        income: inc,
        expense: exp,
        net: inc - exp,
        openCount: r.status === "Offen" ? 1 : 0,
        hasAnyReceipt: hasRec,
        categories: [r.category],
      });
    } else {
      existing.count += 1;
      existing.income += inc;
      existing.expense += exp;
      existing.net += inc - exp;
      if (r.status === "Offen") existing.openCount += 1;
      if (hasRec) existing.hasAnyReceipt = true;
      if (!existing.categories.includes(r.category)) existing.categories.push(r.category);
    }
  }

  const allGroups = Array.from(groupMap.values());
  const missingReceiptGroups = allGroups.filter(
    (g) => g.expense > 0 && !g.hasAnyReceipt
  );
  const groups = allGroups.slice(0, 5);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-100">
            Finanz-Cockpit
          </h1>
          <p className="text-sm text-slate-400">
            Lagebild · Laufende Kostenquote {runningRatio}% · {groups.length} letzte Vorgänge
          </p>
        </div>
        <div className="flex gap-2.5">
          <Link
            href="/immobilien/wirtschaftlichkeit"
            className="rounded-xl border border-[#242E42] bg-[#111622] px-4 py-2 text-sm font-medium text-amber-300 transition hover:border-amber-400/50 hover:bg-[#171E2E]"
          >
            Wirtschaftlichkeit
          </Link>
          <Link
            href="/immobilien/buchungen"
            className="rounded-xl border border-[#242E42] bg-[#111622] px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-amber-400/50 hover:bg-[#171E2E]"
          >
            Journal öffnen
          </Link>
          <Link
            href="/immobilien/neu"
            className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-[#111622] transition hover:bg-amber-300"
          >
            + Buchung
          </Link>
        </div>
      </div>

      {econ && (
        <Link
          href="/immobilien/wirtschaftlichkeit"
          className="group block rounded-2xl border border-[#242E42] bg-[#111622] p-5 transition hover:border-amber-400/50"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-amber-300">
                Wirtschaftlichkeit & Vermögensaufbau
              </p>
              <p className="mt-1 text-sm text-slate-300">
                Zur Simulation, Zinsbindungs-Planung & Darlehensverwaltung →
              </p>
            </div>
            <div className="flex flex-wrap gap-6 text-right tabular-nums">
              <div>
                <p className="text-xs text-slate-400">Restschuld</p>
                <p className="text-base font-semibold text-amber-300">
                  {eurShort.format(num(econ.remaining_debt_eur))}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Rate / Monat</p>
                <p className="text-base font-semibold text-slate-100">
                  {eurShort.format(num(econ.active_monthly_payment_eur))}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Netto-EK</p>
                <p className="text-base font-semibold text-emerald-300">
                  {econ.net_equity_value_eur != null
                    ? eurShort.format(num(econ.net_equity_value_eur))
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">AfA / Jahr</p>
                <p className="text-base font-semibold text-slate-100">
                  {eurShort.format(num(econ.annual_afa_estimate_eur))}
                </p>
              </div>
            </div>
          </div>
        </Link>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-5 tabular-nums">
          <div className="text-xs uppercase tracking-wider text-slate-400">
            Monats-Saldo ({formatMonthLabel(latestMonth)})
          </div>
          <div
            className={`mt-2 text-2xl font-semibold ${
              currentMonthNet >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {currentMonthNet >= 0 ? "+" : ""}
            {eur.format(currentMonthNet)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Vormonat ({formatMonthLabel(prevMonth)}): {eur.format(previousMonthNet)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-5 tabular-nums">
          <div className="text-xs uppercase tracking-wider text-slate-400">
            Laufende Kostenquote
          </div>
          <div className="mt-2 text-2xl font-semibold text-amber-300">
            {runningRatio}%
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {eur.format(runningExpense)} laufend
          </div>
        </div>

        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-5 tabular-nums">
          <div className="text-xs uppercase tracking-wider text-slate-400">
            Offene Posten
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-100">
            {openRows.length} · {eur.format(openSum)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Umlagefähig: {eur.format(allocatableExpense)}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-400/50 bg-[#1A1811] p-5 tabular-nums">
          <div className="text-xs uppercase tracking-wider text-amber-300">
            Vorgänge ohne Beleg
          </div>
          <div className="mt-2 text-2xl font-semibold text-amber-200">
            {missingReceiptGroups.length}
          </div>
          <div className="mt-1 text-xs text-amber-300/80">
            <Link href="/immobilien/buchungen" className="underline underline-offset-2">
              Im Journal nachpflegen
            </Link>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-5 tabular-nums">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Laufender Betrieb vs. Einnahmen</span>
            <span>{runningRatio}%</span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#171E2E]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-red-500"
              style={{ width: `${runningRatio}%` }}
            />
          </div>
          <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
            <span>Anschaffung & Steuern (nicht umlagefähig)</span>
            <span className="font-semibold text-amber-300">
              -{eur.format(acquisitionExpense)}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#242E42] bg-[#111622] p-5 tabular-nums">
          <h2 className="text-sm font-semibold text-slate-100">Action-Items</h2>
          <div className="mt-3 space-y-2 text-xs">
            {openRows.length === 0 && missingReceiptGroups.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2.5 text-emerald-300">
                Alles bezahlt und alle Vorgänge belegt.
              </div>
            ) : (
              missingReceiptGroups.slice(0, 3).map((g) => (
                <div
                  key={g.key}
                  className="flex items-center justify-between rounded-xl bg-[#0B0F17] px-3.5 py-2"
                >
                  <span className="truncate text-slate-200">
                    <span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      BELEG FEHLT
                    </span>
                    {formatGermanDate(g.bookingDate)} · {g.label}
                  </span>
                  <span className="font-semibold text-red-400">
                    -{eur.format(g.expense)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border border-[#242E42] bg-[#111622]">
        <div className="flex items-center justify-between border-b border-[#242E42] px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-100">Letzte Vorgänge</h2>
          <Link
            href="/immobilien/buchungen"
            className="text-xs font-medium text-amber-300 hover:underline"
          >
            Alle anzeigen
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="bg-[#171E2E] text-xs uppercase text-slate-400">
              <tr>
                <th className="px-5 py-3">Datum</th>
                <th className="px-5 py-3">Vorgang</th>
                <th className="px-5 py-3">Einheit / Bereiche</th>
                <th className="px-5 py-3 text-right">Saldo</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2536]">
              {groups.map((g) => (
                <tr key={g.key} className="hover:bg-[#171E2E]/75">
                  <td className="px-5 py-3 whitespace-nowrap text-slate-300">
                    {formatGermanDate(g.bookingDate)}
                  </td>
                  <td className="px-5 py-3 font-medium text-slate-100">
                    {g.label}{" "}
                    <span className="ml-1.5 text-xs text-slate-400">
                      ({g.count} {g.count === 1 ? "Pos." : "Pos."})
                    </span>
                  </td>
                  <td className="px-5 py-3 text-slate-300">
                    {g.unit} · {g.categories.join(", ")}
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-semibold whitespace-nowrap ${
                      g.net >= 0 ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {g.net >= 0 ? "+" : ""}
                    {eur.format(g.net)}
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        g.openCount === 0
                          ? "bg-slate-800 text-slate-200"
                          : "bg-amber-400/20 text-amber-300"
                      }`}
                    >
                      {g.openCount === 0 ? "Bezahlt" : `${g.openCount} offen`}
                    </span>
                  </td>
                </tr>
              ))}
              {groups.length === 0 && (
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