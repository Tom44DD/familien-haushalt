"use client";

import { HouseholdMember } from "@/types/household";

interface MemberCardsProps {
  members: HouseholdMember[];
}

function formatEur(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
  }).format(value);
}

export function MemberCards({ members }: MemberCardsProps) {
  return (
    <section className="grid gap-4 sm:grid-cols-3">
      {members.map((m) => (
        <div
          key={m.id}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-100">
              {m.avatar} {m.name}
            </span>
            <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
              {m.role === "parent" ? "Eltern" : "Kind"}
            </span>
          </div>
          {m.role === "child" ? (
            <div className="mt-3 space-y-1 text-sm">
              <p className="font-medium text-emerald-400">
                Spielzeit-Konto: {m.screenTimeBalanceMin} Min.
              </p>
              <p className="font-medium text-amber-300">
                Bonus-Geld: {formatEur(m.moneyBalanceEur)}
              </p>
              <p className="text-slate-400">Streak: {m.streakDays} Tage</p>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">
              Kann Aufgaben freigeben, neue To-Dos anlegen und Einlösungen
              bestätigen. Kein eigenes Konto.
            </p>
          )}
        </div>
      ))}
    </section>
  );
}