"use client";

import { REWARD_CATALOG, RewardCatalogItem } from "@/data/rewardCatalog";
import { HouseholdMember } from "@/types/household";

type RewardCatalogBarProps = {
  child: HouseholdMember;
  onRequestReward: (item: RewardCatalogItem) => void;
};

export function RewardCatalogBar({ child, onRequestReward }: RewardCatalogBarProps) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-100">Wunsch-Katalog</h2>
        <p className="text-xs text-slate-400">
          Guthaben von {child.name}:{" "}
          <span className="font-medium text-emerald-400">
            {child.screenTimeBalanceMin} Min.
          </span>{" "}
          ·{" "}
          <span className="font-medium text-emerald-400">
            {child.moneyBalanceEur.toFixed(2).replace(".", ",")} €
          </span>
        </p>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {REWARD_CATALOG.map((item) => {
          const canAfford =
            item.type === "screen_time_min"
              ? child.screenTimeBalanceMin >= item.amount
              : child.moneyBalanceEur >= item.amount;

          const costText =
            item.type === "screen_time_min"
              ? `${item.amount} Min.`
              : `${item.amount.toFixed(2).replace(".", ",")} €`;

          return (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-slate-100">{item.label}</p>
                  <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-emerald-300">
                    {costText}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{item.description}</p>
              </div>

              <button
                type="button"
                disabled={!canAfford}
                onClick={() => onRequestReward(item)}
                className="w-full rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {canAfford ? "Anfragen" : "Nicht genug Guthaben"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}