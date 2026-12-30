"use client";

import { useState } from "react";
import type { LoanRecord } from "../EconomicsClient";

interface Props {
  propertyId: string | null;
  propertyName: string;
  loans: LoanRecord[];
  onLoansChange: (next: LoanRecord[]) => void;
  onAfterMutation: () => Promise<void>;
  onFeedback: (msg: string | null) => void;
}

interface LoanDraft {
  remainingDebt: string;
  interestRate: string;
  monthlyPayment: string;
  fixedUntil: string;
  assignedToProperty: boolean;
}

function num(v: string, fallback = 0): number {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

function buildBaseDraft(loan: LoanRecord, propertyId: string | null): LoanDraft {
  return {
    remainingDebt: String(loan.remaining_debt_eur ?? loan.principal_eur ?? 0),
    interestRate: String(loan.interest_rate_pct ?? 0),
    monthlyPayment: String(loan.monthly_payment_eur ?? 0),
    fixedUntil: loan.fixed_until ? loan.fixed_until.slice(0, 10) : "",
    assignedToProperty: Boolean(propertyId && loan.property_id === propertyId),
  };
}

export function LoansSection({
  propertyId,
  propertyName,
  loans,
  onLoansChange,
  onAfterMutation,
  onFeedback,
}: Props) {
  const [draftOverrides, setDraftOverrides] = useState<Record<string, Partial<LoanDraft>>>({});
  const [savingLoanId, setSavingLoanId] = useState<string | null>(null);

  const [showNewLoanForm, setShowNewLoanForm] = useState(false);
  const [newLoanLabel, setNewLoanLabel] = useState("");
  const [newLoanDebt, setNewLoanDebt] = useState("");
  const [newLoanRate, setNewLoanRate] = useState("3.8");
  const [newLoanPayment, setNewLoanPayment] = useState("");
  const [newLoanFixedUntil, setNewLoanFixedUntil] = useState("");
  const [creatingLoan, setCreatingLoan] = useState(false);

  async function handleSaveLoan(loan: LoanRecord) {
    const draft: LoanDraft = {
      ...buildBaseDraft(loan, propertyId),
      ...draftOverrides[loan.id],
    };
    setSavingLoanId(loan.id);
    onFeedback(null);

    try {
      const res = await fetch("/api/immo/loans", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: loan.id,
          propertyId: draft.assignedToProperty ? propertyId : null,
          remainingDebtEur: num(draft.remainingDebt),
          interestRatePct: num(draft.interestRate),
          monthlyPaymentEur: Math.max(0.01, num(draft.monthlyPayment, 0.01)),
          fixedUntil: draft.fixedUntil.trim() ? draft.fixedUntil.trim() : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.schedule) {
        onFeedback(data.error ?? "Darlehen konnte nicht aktualisiert werden.");
        return;
      }
      onLoansChange(loans.map((l) => (l.id === loan.id ? data.schedule : l)));
      setDraftOverrides((prev) => {
        const next = { ...prev };
        delete next[loan.id];
        return next;
      });
      await onAfterMutation();
      onFeedback(`Darlehen „${data.schedule.label}“ aktualisiert.`);
    } finally {
      setSavingLoanId(null);
    }
  }

  async function handleCreateLoan(e: React.FormEvent) {
    e.preventDefault();
    if (!newLoanLabel.trim()) return;
    setCreatingLoan(true);
    onFeedback(null);

    try {
      const debtVal = num(newLoanDebt);
      const res = await fetch("/api/immo/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          label: newLoanLabel.trim(),
          principalEur: debtVal,
          remainingDebtEur: debtVal,
          interestRatePct: num(newLoanRate),
          monthlyPaymentEur: Math.max(0.01, num(newLoanPayment, 0.01)),
          fixedUntil: newLoanFixedUntil.trim() ? newLoanFixedUntil.trim() : null,
          isActive: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.schedule) {
        onFeedback(data.error ?? "Neues Darlehen konnte nicht angelegt werden.");
        return;
      }
      setNewLoanLabel("");
      setNewLoanDebt("");
      setNewLoanPayment("");
      setNewLoanFixedUntil("");
      setShowNewLoanForm(false);
      await onAfterMutation();
      onFeedback(`Darlehen „${data.schedule.label}“ angelegt.`);
    } finally {
      setCreatingLoan(false);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-[#242E42] bg-[#111622] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-100">
          Darlehen &amp; Verknüpfung mit {propertyName}
        </h2>
        <button
          type="button"
          onClick={() => setShowNewLoanForm((prev) => !prev)}
          className="rounded-lg border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/25"
        >
          {showNewLoanForm ? "Abbrechen" : "+ Darlehen"}
        </button>
      </div>

      {showNewLoanForm && (
        <form
          onSubmit={handleCreateLoan}
          className="grid gap-3 rounded-2xl border border-amber-400/30 bg-[#0B0F17] p-4 md:grid-cols-6 md:items-end"
        >
          <label className="space-y-1 text-xs text-slate-300">
            <span>Bezeichnung</span>
            <input
              value={newLoanLabel}
              onChange={(e) => setNewLoanLabel(e.target.value)}
              placeholder="z. B. KfW / Zweitdarlehen"
              className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100"
            />
          </label>
          <label className="space-y-1 text-xs text-slate-300">
            <span>Summe (€)</span>
            <input
              value={newLoanDebt}
              onChange={(e) => setNewLoanDebt(e.target.value)}
              className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs text-slate-300">
            <span>Zins (% p.a.)</span>
            <input
              value={newLoanRate}
              onChange={(e) => setNewLoanRate(e.target.value)}
              className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs text-slate-300">
            <span>Rate (€/M)</span>
            <input
              value={newLoanPayment}
              onChange={(e) => setNewLoanPayment(e.target.value)}
              className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs text-slate-300">
            <span>Zinsbindung bis</span>
            <input
              type="date"
              value={newLoanFixedUntil}
              onChange={(e) => setNewLoanFixedUntil(e.target.value)}
              className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
            />
          </label>
          <button
            type="submit"
            disabled={creatingLoan}
            className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-[#111622] hover:bg-amber-300 disabled:opacity-50"
          >
            {creatingLoan ? "Legt an…" : "Anlegen"}
          </button>
        </form>
      )}

      {loans.length === 0 ? (
        <p className="text-xs text-slate-400">Keine Darlehenszeilen vorhanden.</p>
      ) : (
        <div className="space-y-3">
          {loans.map((loan) => {
            const draft: LoanDraft = {
              ...buildBaseDraft(loan, propertyId),
              ...draftOverrides[loan.id],
            };
            return (
              <div
                key={loan.id}
                className="grid gap-3 rounded-2xl border border-[#242E42] bg-[#0B0F17] p-4 md:grid-cols-7 md:items-end"
              >
                <div className="md:col-span-2">
                  <p className="text-sm font-medium text-slate-100">{loan.label}</p>
                  <label className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                    <input
                      type="checkbox"
                      checked={draft.assignedToProperty}
                      disabled={!propertyId}
                      onChange={(e) =>
                        setDraftOverrides((prev) => ({
                          ...prev,
                          [loan.id]: { ...prev[loan.id], assignedToProperty: e.target.checked },
                        }))
                      }
                    />
                    <span>Objekt verknüpft</span>
                  </label>
                </div>
                <label className="space-y-1 text-xs text-slate-300">
                  <span>Restschuld (€)</span>
                  <input
                    value={draft.remainingDebt}
                    onChange={(e) =>
                      setDraftOverrides((prev) => ({
                        ...prev,
                        [loan.id]: { ...prev[loan.id], remainingDebt: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs text-slate-300">
                  <span>Zins (% p.a.)</span>
                  <input
                    value={draft.interestRate}
                    onChange={(e) =>
                      setDraftOverrides((prev) => ({
                        ...prev,
                        [loan.id]: { ...prev[loan.id], interestRate: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs text-slate-300">
                  <span>Rate (€/M)</span>
                  <input
                    value={draft.monthlyPayment}
                    onChange={(e) =>
                      setDraftOverrides((prev) => ({
                        ...prev,
                        [loan.id]: { ...prev[loan.id], monthlyPayment: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs text-slate-300">
                  <span>Zinsbindung bis</span>
                  <input
                    type="date"
                    value={draft.fixedUntil}
                    onChange={(e) =>
                      setDraftOverrides((prev) => ({
                        ...prev,
                        [loan.id]: { ...prev[loan.id], fixedUntil: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-[#242E42] bg-[#111622] px-2.5 py-1.5 text-slate-100 tabular-nums"
                  />
                </label>
                <button
                  type="button"
                  disabled={savingLoanId === loan.id}
                  onClick={() => void handleSaveLoan(loan)}
                  className="rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-[#111622] hover:bg-amber-300 disabled:opacity-50"
                >
                  {savingLoanId === loan.id ? "Speichert…" : "Darlehen sichern"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}