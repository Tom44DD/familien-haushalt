"use client";

import { useState } from "react";
import { Cadence, RewardType } from "@/types/household";

type CreateTaskFormProps = {
  onCreate: (input: {
    title: string;
    description: string;
    cadence: Cadence;
    assigneeId: string;
    rewardType: RewardType;
    screenTimeMin: number;
    moneyEur: number;
  }) => void;
};

export function CreateTaskForm({ onCreate }: CreateTaskFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [cadence, setCadence] = useState<Cadence>("weekly");
  const [assigneeId, setAssigneeId] = useState<string>("mia");
  const [rewardType, setRewardType] = useState<RewardType>("screen_time_min");
  const [screenTimeMin, setScreenTimeMin] = useState<number>(15);
  const [moneyEur, setMoneyEur] = useState<number>(0);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;

    onCreate({
      title: title.trim(),
      description: description.trim(),
      cadence,
      assigneeId,
      rewardType,
      screenTimeMin: Number.isFinite(screenTimeMin) ? Math.max(0, screenTimeMin) : 0,
      moneyEur: Number.isFinite(moneyEur) ? Math.max(0, moneyEur) : 0,
    });

    setTitle("");
    setDescription("");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4"
    >
      <h2 className="text-lg font-semibold">Neue Haushaltsaufgabe anlegen</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          type="text"
          required
          placeholder="Titel (z. B. Flur saugen)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        />
        <input
          type="text"
          placeholder="Kurze Beschreibung (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        />
        <select
          value={cadence}
          onChange={(e) => setCadence(e.target.value as Cadence)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        >
          <option value="daily">Täglich</option>
          <option value="weekly">Wöchentlich</option>
          <option value="monthly">Monatlich</option>
          <option value="once">Einmalig</option>
        </select>
        <select
          value={assigneeId}
          onChange={(e) => setAssigneeId(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        >
          <option value="mia">Mia</option>
          <option value="any">Jeder (frei wählbar)</option>
          <option value="tom">Tom</option>
          <option value="romina">Romina</option>
        </select>
        <select
          value={rewardType}
          onChange={(e) => setRewardType(e.target.value as RewardType)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        >
          <option value="screen_time_min">Bonus-Spielzeit (Min.)</option>
          <option value="money_eur">Geldbetrag (€)</option>
          <option value="both">Spielzeit + Geld</option>
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            step={5}
            value={screenTimeMin}
            onChange={(e) => setScreenTimeMin(Number(e.target.value))}
            placeholder="Minuten"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min={0}
            step={0.5}
            value={moneyEur}
            onChange={(e) => setMoneyEur(Number(e.target.value))}
            placeholder="Euro"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
        </div>
      </div>
      <button
        type="submit"
        className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
      >
        Aufgabe speichern
      </button>
    </form>
  );
}