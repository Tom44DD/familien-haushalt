"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export interface ImmoJournalRow {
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
  note: string | null;
}

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const toNum = (v: number | string | null | undefined) =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

export function JournalTableClient({ initialRows }: { initialRows: ImmoJournalRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<ImmoJournalRow[]>(initialRows);
  const [filter, setFilter] = useState<"ALL" | "Einnahme" | "Ausgabe" | "Offen">("ALL");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === "Einnahme" && row.entry_type !== "Einnahme") return false;
      if (filter === "Ausgabe" && row.entry_type !== "Ausgabe") return false;
      if (filter === "Offen" && row.status !== "Offen") return false;
      if (!q) return true;
      return (
        row.doc_ref.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        (row.unit ?? "").toLowerCase().includes(q) ||
        (row.note ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, filter, query]);

  const totals = useMemo(() => {
    const income = filtered.reduce((sum, r) => sum + toNum(r.income_eur), 0);
    const expense = filtered.reduce((sum, r) => sum + toNum(r.expense_eur), 0);
    return { income, expense, net: income - expense };
  }, [filtered]);

  async function handleToggleStatus(row: ImmoJournalRow) {
    const nextStatus = row.status === "Bezahlt" ? "Offen" : "Bezahlt";
    setBusyId(row.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/immo/journal/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback(body.error ?? `Status-Update fehlgeschlagen (${res.status}).`);
        return;
      }
      setRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, status: nextStatus } : r))
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/immo/journal/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback(body.error ?? `Löschen fehlgeschlagen (${res.status}).`);
        return;
      }
      setRows((prev) => prev.filter((r) => r.id !== id));
      setConfirmId(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1">
          {(
            [
              ["ALL", "Alle"],
              ["Einnahme", "Einnahmen"],
              ["Ausgabe", "Ausgaben"],
              ["Offen", "Offen"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                filter === key
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Suche nach Beleg, WG-Zimmer, Notiz…"
            className="w-64 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500"
          />
          <Link
            href="/immobilien/neu"
            className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            + Buchung
          </Link>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {feedback}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm tabular-nums">
          <span className="text-slate-400">Filter-Einnahmen: </span>
          <span className="font-semibold text-emerald-400">{eur.format(totals.income)}</span>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm tabular-nums">
          <span className="text-slate-400">Filter-Ausgaben: </span>
          <span className="font-semibold text-rose-400">{eur.format(totals.expense)}</span>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm tabular-nums">
          <span className="text-slate-400">Saldo: </span>
          <span className="font-semibold text-slate-100">{eur.format(totals.net)}</span>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Datum</th>
                <th className="px-4 py-3">Beleg</th>
                <th className="px-4 py-3">Kategorie</th>
                <th className="px-4 py-3">Einheit</th>
                <th className="px-4 py-3 text-right">Betrag</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filtered.map((row) => {
                const amt =
                  row.entry_type === "Einnahme"
                    ? toNum(row.income_eur)
                    : toNum(row.expense_eur);
                const isBusy = busyId === row.id;
                const isConfirming = confirmId === row.id;

                return (
                  <tr key={row.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap">{row.booking_date}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{row.doc_ref}</div>
                      {row.note && (
                        <div className="text-xs text-slate-400">{row.note}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {row.category}
                      {row.allocatable && (
                        <span className="ml-2 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                          umlagefähig
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-400">{row.unit ?? "WE 14 Gesamt"}</td>
                    <td
                      className={`px-4 py-3 text-right font-medium whitespace-nowrap ${
                        row.entry_type === "Einnahme"
                          ? "text-emerald-400"
                          : "text-rose-400"
                      }`}
                    >
                      {row.entry_type === "Einnahme" ? "+" : "-"}
                      {eur.format(amt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleStatus(row)}
                        title="Status umschalten"
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs transition disabled:opacity-50 ${
                          row.status === "Bezahlt"
                            ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                            : "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                        }`}
                      >
                        {row.status}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {isConfirming ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(row.id)}
                            className="rounded-lg bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/30 disabled:opacity-50"
                          >
                            {isBusy ? "Löscht…" : "Wirklich löschen"}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmId(null)}
                            className="rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
                          >
                            Abbruch
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmId(row.id)}
                          className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs text-rose-300 transition hover:bg-rose-500/15 disabled:opacity-50"
                        >
                          Löschen
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Keine passenden Buchungen gefunden.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}