"use client";

import { useState } from "react";
import { uploadWishGoalImage } from "@/lib/wishGoalStorage";
import { ChoreTask, FamilyMember, WishGoal } from "@/types/household";

type WishGoalCardProps = {
  child: FamilyMember;
  wishGoals: WishGoal[];
  tasks: ChoreTask[];
  isParent: boolean;
  defaultCollapsed?: boolean;
  onSaveGoal: (goal: Omit<WishGoal, "updatedAt">, setAsActive?: boolean) => void;
  onSetActiveGoal: (goalId: string) => void;
  onDeleteGoal: (goalId: string) => void;
};

function formatAmount(amount: number, type: WishGoal["type"]): string {
  if (type === "money_eur") {
    return `${amount.toFixed(2).replace(".", ",")} €`;
  }
  return `${Math.round(amount)} Min.`;
}

export function WishGoalCard({
  child,
  wishGoals,
  tasks,
  isParent,
  defaultCollapsed = false,
  onSaveGoal,
  onSetActiveGoal,
  onDeleteGoal,
}: WishGoalCardProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [draftGoalId, setDraftGoalId] = useState<string>(() => `goal-${Date.now()}`);
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageError, setImageError] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [type, setType] = useState<WishGoal["type"]>("money_eur");
  const [targetAmount, setTargetAmount] = useState("25");
  const [setAsActive, setSetAsActive] = useState(true);

  const activeGoal = wishGoals.find((g) => g.active) ?? wishGoals[0] ?? null;

  function openCreate() {
    setCollapsed(false);
    setEditingId(null);
    setDraftGoalId(`goal-${Date.now()}`);
    setTitle("");
    setDescription("");
    setImageUrl("");
    setImageError("");
    setUploadingImage(false);
    setType("money_eur");
    setTargetAmount("25");
    setSetAsActive(wishGoals.length === 0);
    setCreatingNew(true);
  }

  function openEdit(goal: WishGoal) {
    setCollapsed(false);
    setCreatingNew(false);
    setEditingId(goal.id);
    setDraftGoalId(goal.id);
    setTitle(goal.title);
    setDescription(goal.description ?? "");
    setImageUrl(goal.imageUrl ?? "");
    setImageError("");
    setUploadingImage(false);
    setType(goal.type);
    setTargetAmount(
      goal.type === "screen_time_min"
        ? String(Math.round(goal.targetAmount))
        : String(goal.targetAmount)
    );
    setSetAsActive(goal.active);
  }

  function handleTypeChange(nextType: WishGoal["type"]) {
    setType(nextType);
    if (nextType === "screen_time_min") {
      const parsed = Number(String(targetAmount).replace(",", "."));
      setTargetAmount(
        Number.isFinite(parsed) && parsed > 0 ? String(Math.round(parsed)) : "60"
      );
    } else if (targetAmount === "60" || !targetAmount.trim()) {
      setTargetAmount("25");
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImageError("");
    setUploadingImage(true);
    try {
      const publicUrl = await uploadWishGoalImage(draftGoalId, file);
      setImageUrl(publicUrl);
    } catch (err: unknown) {
      setImageError(
        err instanceof Error
          ? err.message
          : "Upload in Supabase Storage fehlgeschlagen."
      );
    } finally {
      setUploadingImage(false);
    }
  }

  function closeForm() {
    setCreatingNew(false);
    setEditingId(null);
    setImageError("");
    setUploadingImage(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (uploadingImage) return;

    const trimmed = title.trim();
    const parsedTarget = Number(String(targetAmount).replace(",", "."));
    if (!trimmed || !Number.isFinite(parsedTarget) || parsedTarget <= 0) return;

    const id = editingId ?? draftGoalId;
    const existing = wishGoals.find((g) => g.id === id);
    const trimmedUrl = imageUrl.trim();

    onSaveGoal(
      {
        id,
        title: trimmed,
        description: description.trim(),
        ...(trimmedUrl ? { imageUrl: trimmedUrl } : {}),
        type,
        targetAmount:
          type === "money_eur"
            ? Number(parsedTarget.toFixed(2))
            : Math.max(1, Math.round(parsedTarget)),
        active: existing ? existing.active : setAsActive,
      },
      setAsActive
    );
    closeForm();
  }

  function getProgress(goal: WishGoal) {
    const currentBalance =
      goal.type === "money_eur" ? child.moneyBalanceEur : child.screenTimeBalanceMin;
    const remaining = Math.max(0, Number((goal.targetAmount - currentBalance).toFixed(2)));
    const percent = Math.min(100, Math.max(0, (currentBalance / goal.targetAmount) * 100));

    const openChildRewardSum = tasks
      .filter(
        (t) =>
          t.status !== "approved" &&
          (t.assigneeId === child.id || t.assigneeId === "any")
      )
      .reduce((sum, t) => {
        if (goal.type === "money_eur") {
          return t.rewardType === "money_eur" || t.rewardType === "both"
            ? sum + t.moneyEur
            : sum;
        }
        return t.rewardType === "screen_time_min" || t.rewardType === "both"
          ? sum + t.screenTimeMin
          : sum;
      }, 0);

    const rewardValues = tasks
      .filter((t) => t.assigneeId === child.id || t.assigneeId === "any")
      .map((t) =>
        goal.type === "money_eur"
          ? t.rewardType === "money_eur" || t.rewardType === "both"
            ? t.moneyEur
            : 0
          : t.rewardType === "screen_time_min" || t.rewardType === "both"
            ? t.screenTimeMin
            : 0
      )
      .filter((v) => v > 0);

    const estimatedTasksNeeded =
      remaining > 0 && rewardValues.length > 0
        ? Math.max(
            1,
            Math.ceil(
              remaining / (rewardValues.reduce((a, b) => a + b, 0) / rewardValues.length)
            )
          )
        : null;

    return { currentBalance, remaining, percent, openChildRewardSum, estimatedTasksNeeded };
  }

  const showForm = isParent && (creatingNew || editingId !== null);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Wunschziele von {child.name}
          </h2>
          <p className="text-xs text-slate-400">
            {activeGoal
              ? (() => {
                  const p = getProgress(activeGoal);
                  return p.remaining === 0
                    ? `Aktives Ziel „${activeGoal.title}“ erreicht.`
                    : `Aktives Ziel: Noch ${formatAmount(p.remaining, activeGoal.type)} bis „${activeGoal.title}“.`;
                })()
              : "Noch keine Wunschziele hinterlegt."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isParent && wishGoals.length > 0 && (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              {collapsed ? "Einblenden" : "Einklappen"}
            </button>
          )}

          {isParent && (
            <button
              type="button"
              onClick={openCreate}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              + Neues Ziel
            </button>
          )}
        </div>
      </div>

      {!collapsed && wishGoals.length > 0 && (
        <div className="space-y-2.5">
          {wishGoals.map((goal) => {
            const p = getProgress(goal);
            const isEditingThis = editingId === goal.id;

            return (
              <div
                key={goal.id}
                className={`space-y-2.5 rounded-xl border p-3.5 ${
                  goal.active
                    ? "border-emerald-500/40 bg-slate-950/85"
                    : "border-slate-800 bg-slate-950/60"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {goal.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={goal.imageUrl}
                        alt={goal.title}
                        className="h-14 w-14 shrink-0 rounded-lg border border-slate-700 object-cover"
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-100">{goal.title}</p>
                        {goal.active && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-medium text-emerald-300">
                            Aktiv
                          </span>
                        )}
                      </div>
                      {goal.description && (
                        <p className="text-xs text-slate-400">{goal.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-emerald-300">
                      {formatAmount(p.currentBalance, goal.type)}
                    </span>
                    <span className="text-slate-500">
                      / {formatAmount(goal.targetAmount, goal.type)} ({Math.round(p.percent)}%)
                    </span>

                    {isParent && (
                      <>
                        {!goal.active && (
                          <button
                            type="button"
                            onClick={() => onSetActiveGoal(goal.id)}
                            className="ml-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300"
                          >
                            Aktivieren
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => (isEditingThis ? closeForm() : openEdit(goal))}
                          className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-slate-500"
                        >
                          {isEditingThis ? "Schließen" : "Bearbeiten"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGoal(goal.id)}
                          className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                        >
                          Löschen
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${p.percent}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>
                    {p.remaining === 0
                      ? "Ziel erreicht – kann eingelöst werden."
                      : `Noch ${formatAmount(p.remaining, goal.type)} offen · In offenen Aufgaben: ${formatAmount(p.openChildRewardSum, goal.type)}`}
                  </span>
                  {p.estimatedTasksNeeded !== null && p.remaining > 0 && (
                    <span>Richtwert: ca. {p.estimatedTasksNeeded} Aufgabe(n)</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="grid gap-3 rounded-xl border border-slate-700/80 bg-slate-950 p-3.5 sm:grid-cols-2"
        >
          <input
            type="text"
            required
            placeholder="Wunsch (z. B. LEGO Set / Mario Kart)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
          />
          <input
            type="text"
            placeholder="Notiz (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
          />
          <select
            value={type}
            onChange={(e) => handleTypeChange(e.target.value as WishGoal["type"])}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
          >
            <option value="money_eur">Sparen auf Geldbetrag (€)</option>
            <option value="screen_time_min">Sparen auf Spielzeit (Min.)</option>
          </select>
          <input
            type="number"
            min={type === "money_eur" ? 0.5 : 1}
            step={type === "money_eur" ? 0.5 : 1}
            required
            value={targetAmount}
            onChange={(e) =>
              setTargetAmount(
                type === "screen_time_min"
                  ? e.target.value.replace(/[^\d]/g, "")
                  : e.target.value
              )
            }
            placeholder={type === "money_eur" ? "Zielbetrag in €" : "Ziel in ganzen Minuten"}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
          />

          <div className="space-y-2 sm:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="url"
                placeholder="Bild-URL (https://...) optional"
                value={imageUrl.startsWith("data:") ? "" : imageUrl}
                onChange={(e) => {
                  setImageError("");
                  setImageUrl(e.target.value);
                }}
                className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
              />
              <label className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-slate-500">
                {uploadingImage ? "Lädt hoch..." : "Bild hochladen"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingImage}
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {imageUrl && (
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => {
                    setImageUrl("");
                    setImageError("");
                  }}
                  className="rounded-lg border border-slate-700 px-2.5 py-2 text-xs text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                >
                  Bild entfernen
                </button>
              )}
            </div>

            {imageError && <p className="text-xs text-rose-400">{imageError}</p>}

            {imageUrl && (
              <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/60 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt="Vorschau"
                  className="h-14 w-14 rounded-md object-cover"
                />
                <span className="text-xs text-slate-400">
                  {imageUrl.startsWith("data:")
                    ? "Lokale Vorschau (nicht über Storage hochgeladen)."
                    : "In Supabase Storage / URL hinterlegt."}
                </span>
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 sm:col-span-2">
            <input
              type="checkbox"
              checked={setAsActive}
              onChange={(e) => setSetAsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
            />
            Als aktives Hauptziel hervorheben
          </label>

          <div className="flex items-center justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={closeForm}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={uploadingImage}
              className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {uploadingImage
                ? "Upload läuft..."
                : editingId
                  ? "Änderungen speichern"
                  : "Ziel hinzufügen"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}