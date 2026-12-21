"use client";

import { useState } from "react";
import { REWARD_CATALOG, RewardCatalogItem } from "@/data/rewardCatalog";
import { FamilyMember } from "@/types/household";

type RewardCatalogBarProps = {
  child: FamilyMember;
  customItems?: RewardCatalogItem[];
  isParent?: boolean;
  onRequestReward: (item: RewardCatalogItem) => void;
  onSaveCustomItem?: (item: RewardCatalogItem) => void;
  onDeleteCustomItem?: (itemId: string) => void;
};

export function RewardCatalogBar({
  child,
  customItems = [],
  isParent = false,
  onRequestReward,
  onSaveCustomItem,
  onDeleteCustomItem,
}: RewardCatalogBarProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isStaticDefault, setIsStaticDefault] = useState(false);
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<RewardCatalogItem["type"]>("money_eur");
  const [amount, setAmount] = useState("5");

  const customIds = new Set(customItems.map((item) => item.id));
  const items = [...customItems, ...REWARD_CATALOG];

  function openNew() {
    setEditingId(null);
    setIsStaticDefault(false);
    setLabel("");
    setDescription("");
    setType("money_eur");
    setAmount("5");
    setFormOpen(true);
  }

  function openEdit(item: RewardCatalogItem, isDefault: boolean) {
    setEditingId(isDefault ? `rw-${Date.now()}` : item.id);
    setIsStaticDefault(isDefault);
    setLabel(item.label);
    setDescription(item.description ?? "");
    setType(item.type);
    setAmount(
      item.type === "screen_time_min"
        ? String(Math.round(item.amount))
        : String(item.amount)
    );
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingId(null);
    setIsStaticDefault(false);
  }

  function handleTypeChange(nextType: RewardCatalogItem["type"]) {
    setType(nextType);
    if (nextType === "screen_time_min") {
      const parsed = Number(String(amount).replace(",", "."));
      setAmount(Number.isFinite(parsed) && parsed > 0 ? String(Math.round(parsed)) : "30");
    } else if (amount === "30" || !amount.trim()) {
      setAmount("5");
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onSaveCustomItem) return;
    const trimmed = label.trim();
    const parsed = Number(String(amount).replace(",", "."));
    if (!trimmed || !Number.isFinite(parsed) || parsed <= 0) return;

    const nextItem: RewardCatalogItem = {
      id: editingId ?? `rw-${Date.now()}`,
      label: trimmed,
      description: description.trim(),
      type,
      amount:
        type === "money_eur"
          ? Number(parsed.toFixed(2))
          : Math.max(1, Math.round(parsed)),
    };

    onSaveCustomItem(nextItem);
    closeForm();
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Wunschkatalog</h2>
          <p className="text-xs text-slate-400">
            Voreinstellungen einlösen – im Elternmodus lassen sich Einträge klonen, bearbeiten oder neu anlegen.
          </p>
        </div>

        {isParent && onSaveCustomItem && (
          <button
            type="button"
            onClick={openNew}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
          >
            + Neuer Eintrag
          </button>
        )}
      </div>

      {isParent && formOpen && onSaveCustomItem && (
        <form
          onSubmit={handleSubmit}
          className="grid gap-3 rounded-xl border border-slate-700/80 bg-slate-950 p-3.5 sm:grid-cols-3"
        >
          <input
            type="text"
            required
            placeholder="Bezeichnung (z. B. Eis essen)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
          />
          <select
            value={type}
            onChange={(e) => handleTypeChange(e.target.value as RewardCatalogItem["type"])}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
          >
            <option value="money_eur">Geld (€)</option>
            <option value="screen_time_min">Spielzeit (Min.)</option>
          </select>
          <input
            type="number"
            min={type === "money_eur" ? 0.5 : 1}
            step={type === "money_eur" ? 0.5 : 1}
            required
            value={amount}
            onChange={(e) =>
              setAmount(
                type === "screen_time_min"
                  ? e.target.value.replace(/[^\d]/g, "")
                  : e.target.value
              )
            }
            placeholder={type === "money_eur" ? "Kosten in €" : "Kosten in Min."}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
          />
          <input
            type="text"
            placeholder="Beschreibung (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 sm:col-span-3"
          />
          <div className="flex items-center justify-between gap-2 sm:col-span-3">
            <span className="text-[11px] text-slate-400">
              {isStaticDefault
                ? "Standard-Eintrag wird als eigene Kopie gespeichert."
                : editingId
                  ? "Eigenen Katalog-Eintrag bearbeiten."
                  : "Neuen eigenen Katalog-Eintrag hinzufügen."}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeForm}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                {isStaticDefault ? "Als Kopie speichern" : "Speichern"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid gap-2.5 sm:grid-cols-2">
        {items.map((item) => {
          const isCustom = customIds.has(item.id);
          const canAfford =
            item.type === "screen_time_min"
              ? child.screenTimeBalanceMin >= item.amount
              : child.moneyBalanceEur >= item.amount;

          const costText =
            item.type === "screen_time_min"
              ? `${Math.round(item.amount)} Min.`
              : `${item.amount.toFixed(2).replace(".", ",")} €`;

          return (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate text-sm font-medium text-slate-100">{item.label}</p>
                  {isCustom && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                      Eigener
                    </span>
                  )}
                </div>
                {item.description && (
                  <p className="truncate text-xs text-slate-400">{item.description}</p>
                )}
                <p className="text-xs text-slate-400">Kosten: {costText}</p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onRequestReward(item)}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Anfragen
                </button>

                {isParent && onSaveCustomItem && (
                  <button
                    type="button"
                    onClick={() => openEdit(item, !isCustom)}
                    className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-slate-500 hover:text-white"
                  >
                    {isCustom ? "Bearbeiten" : "Klonen"}
                  </button>
                )}

                {isParent && isCustom && onDeleteCustomItem && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomItem(item.id)}
                    className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                  >
                    Löschen
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}