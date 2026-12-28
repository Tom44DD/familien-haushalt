"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { LoanSchedule } from "@/lib/immoLoanSchedules";

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

export function LoanScheduleManager({
  initialSchedules,
}: {
  initialSchedules: LoanSchedule[];
}) {
  const router = useRouter();
  const [schedules, setSchedules] = useState<LoanSchedule[]>(initialSchedules);
  const [label, setLabel] = useState("Annuitätendarlehen WE 14");
  const [amountEur, setAmountEur] = useState("");
  const [startMonth, setStartMonth] = useState("2026-04");
  const [endMonth, setEndMonth] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = Number(amountEur.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Bitte einen gültigen Monatsabschlag > 0 € eingeben.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/immo/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: label.trim() || "Darlehen WE 14",
          monthlyPaymentEur: parsed,
          startMonth,
          endMonth: endMonth.trim() ? endMonth.trim() : null,
          isActive: true,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.schedule) {
        setError(body.error ?? "Speichern fehlgeschlagen.");
        return;
      }

      const s = body.schedule;
      setSchedules((prev) => [
        {
          id: s.id,
          label: s.label,
          monthlyPaymentCents: Math.round(Number(s.monthly_payment_eur) * 100),
          startMonth: s.start_month,
          endMonth: s.end_month,
          isActive: Boolean(s.is_active),
        },
        ...prev,
      ]);
      setAmountEur("");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(item: LoanSchedule) {
    const res = await fetch("/api/immo/loans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
    });
    if (!res.ok) return;
    setSchedules((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, isActive: !s.isActive } : s))
    );
    router.refresh();
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/immo/loans?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) return;
    setSchedules((prev) => prev.filter((s) => s.id !== id));
    router.refresh();
  }

  return (
    <section className="space-y-4 rounded-3xl border border-[#242E42] bg-[#111622] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Fester Darlehens- & Abschlagplan (Server)
          </h3>
          <p className="text-xs text-slate-400">
            Wird automatisch in Monats-Eigenbeitrag, Jahresbilanz und Kostenquote eingerechnet.
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="grid gap-3 md:grid-cols-5">
        <input
          type="text"
          required
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Bezeichnung"
          className="rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 md:col-span-2"
        />
        <input
          type="text"
          inputMode="decimal"
          required
          value={amountEur}
          onChange={(e) => setAmountEur(e.target.value)}
          placeholder="Abschlag €/Monat"
          className="rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 tabular-nums"
        />
        <input
          type="month"
          required
          value={startMonth}
          onChange={(e) => setStartMonth(e.target.value)}
          className="rounded-xl border border-[#242E42] bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
        />
        <div className="flex gap-2">
          <input
            type="month"
            value={endMonth}
            onChange={(e) => setEndMonth(e.target.value)}
            className="w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-2.5 py-2 text-sm text-slate-100"
          />
          <button
            type="submit"
            disabled={saving}
            className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-semibold text-[#111622] hover:bg-amber-300 disabled:opacity-50"
          >
            {saving ? "…" : "Speichern"}
          </button>
        </div>
      </form>

      {error && (
        <p className="rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-300">
          {error}
        </p>
      )}

      {schedules.length > 0 && (
        <div className="divide-y divide-[#1D2536] rounded-2xl border border-[#242E42] bg-[#0B0F17]">
          {schedules.map((s) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm"
            >
              <div>
                <span className="font-medium text-slate-100">{s.label}</span>
                <span className="ml-2 text-xs text-slate-400">
                  ab {s.startMonth}
                  {s.endMonth ? ` bis ${s.endMonth}` : " (laufend)"}
                </span>
              </div>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="font-semibold text-red-400">
                  -{eur.format(s.monthlyPaymentCents / 100)}/Mo.
                </span>
                <button
                  type="button"
                  onClick={() => handleToggle(s)}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    s.isActive
                      ? "bg-amber-400/20 text-amber-300"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {s.isActive ? "Aktiv" : "Pausiert"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  className="text-xs text-slate-400 hover:text-red-400"
                >
                  Löschen
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}