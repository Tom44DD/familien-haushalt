"use client";

import { useState } from "react";
import { CHORE_TEMPLATES, ChoreTemplate } from "@/data/choreTemplates";
import { Cadence, HouseholdMember, RewardType } from "@/types/household";

type ChoreTemplatesBarProps = {
  members: HouseholdMember[];
  customTemplates?: ChoreTemplate[];
  onApplyTemplate: (template: ChoreTemplate) => void;
  onSaveCustomTemplate?: (template: ChoreTemplate) => void;
  onDeleteCustomTemplate?: (templateId: string) => void;
};

type TemplateArea = ChoreTemplate["area"];

const CADENCE_LABEL: Record<Cadence, string> = {
  once: "Einmalig",
  daily: "Täglich",
  weekly: "Wöchentlich",
  monthly: "Monatlich",
};

function getAvailableAreas(currentArea?: TemplateArea): TemplateArea[] {
  const base: TemplateArea[] = ["Zimmer", "Flur", "Küche", "Bad"];
  const fromCatalog = CHORE_TEMPLATES.map((t) => t.area);
  const all = Array.from(new Set<TemplateArea>([...base, ...fromCatalog]));
  if (currentArea && !all.includes(currentArea)) {
    return [currentArea, ...all];
  }
  return all;
}

function EditTemplateModal({
  template,
  members,
  isStaticDefault,
  onSave,
  onClose,
}: {
  template: ChoreTemplate;
  members: HouseholdMember[];
  isStaticDefault: boolean;
  onSave: (updated: ChoreTemplate, saveAsNew: boolean) => void;
  onClose: () => void;
}) {
  const availableAreas = getAvailableAreas(template.area);

  const [title, setTitle] = useState(template.title);
  const [description, setDescription] = useState(template.description);
  const [area, setArea] = useState<TemplateArea>(template.area);
  const [cadence, setCadence] = useState<Cadence>(template.cadence);
  const [assigneeId, setAssigneeId] = useState<string>(template.assigneeId);
  const [rewardType, setRewardType] = useState<RewardType>(template.rewardType);
  const [screenTimeMin, setScreenTimeMin] = useState(String(template.screenTimeMin));
  const [moneyEur, setMoneyEur] = useState(String(template.moneyEur));

  const selectedMember =
    assigneeId === "any" ? undefined : members.find((m) => m.id === assigneeId);
  const isParentAssignee = selectedMember?.role === "parent";

  function handleAssigneeChange(nextId: string) {
    setAssigneeId(nextId);
    const nextMember = nextId === "any" ? undefined : members.find((m) => m.id === nextId);
    if (nextMember?.role === "parent") {
      setScreenTimeMin("0");
      setMoneyEur("0");
      setRewardType("screen_time_min");
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const parsedMin = Number(screenTimeMin);
    const parsedEur = Number(moneyEur);

    const updated: ChoreTemplate = {
      ...template,
      id: isStaticDefault ? `tpl-${Date.now()}` : template.id,
      title: trimmedTitle,
      description: description.trim(),
      area,
      cadence,
      assigneeId,
      rewardType: isParentAssignee ? "screen_time_min" : rewardType,
      screenTimeMin: isParentAssignee
        ? 0
        : Number.isFinite(parsedMin)
          ? Math.max(0, Math.round(parsedMin))
          : 0,
      moneyEur: isParentAssignee
        ? 0
        : Number.isFinite(parsedEur)
          ? Math.max(0, Number(parsedEur.toFixed(2)))
          : 0,
    };

    onSave(updated, isStaticDefault);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              {isStaticDefault ? "Als eigene Vorlage speichern" : "Vorlage bearbeiten"}
            </h3>
            {isStaticDefault && (
              <p className="text-xs text-slate-400">
                Standard-Vorlagen bleiben erhalten; deine Änderung wird als eigene Vorlage abgelegt.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            Schließen
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="tpl-title" className="block text-xs text-slate-300">
              Titel
            </label>
            <input
              id="tpl-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="tpl-desc" className="block text-xs text-slate-300">
              Beschreibung
            </label>
            <textarea
              id="tpl-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="tpl-area" className="block text-xs text-slate-300">
                Bereich
              </label>
              <select
                id="tpl-area"
                value={area}
                onChange={(e) => setArea(e.target.value as TemplateArea)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
              >
                {availableAreas.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="tpl-cadence" className="block text-xs text-slate-300">
                Turnus
              </label>
              <select
                id="tpl-cadence"
                value={cadence}
                onChange={(e) => setCadence(e.target.value as Cadence)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
              >
                <option value="daily">Täglich</option>
                <option value="weekly">Wöchentlich</option>
                <option value="monthly">Monatlich</option>
                <option value="once">Einmalig</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="tpl-assignee" className="block text-xs text-slate-300">
                Zuweisung
              </label>
              <select
                id="tpl-assignee"
                value={assigneeId}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
              >
                <option value="any">Alle / Offen</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.role === "parent" ? "(ohne Konto)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isParentAssignee ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-400">
              Eltern-Vorlagen haben kein Guthaben und keinen Streak.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="tpl-reward" className="block text-xs text-slate-300">
                  Belohnungstyp
                </label>
                <select
                  id="tpl-reward"
                  value={rewardType}
                  onChange={(e) => setRewardType(e.target.value as RewardType)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
                >
                  <option value="screen_time_min">Spielzeit (Min.)</option>
                  <option value="money_eur">Geld (€)</option>
                  <option value="both">Beides</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="tpl-min" className="block text-xs text-slate-300">
                  Minuten
                </label>
                <input
                  id="tpl-min"
                  type="number"
                  min={0}
                  step={5}
                  value={screenTimeMin}
                  onChange={(e) => setScreenTimeMin(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="tpl-eur" className="block text-xs text-slate-300">
                  Betrag (€)
                </label>
                <input
                  id="tpl-eur"
                  type="number"
                  min={0}
                  step={0.5}
                  value={moneyEur}
                  onChange={(e) => setMoneyEur(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {isStaticDefault ? "Als eigene Vorlage speichern" : "Speichern"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ChoreTemplatesBar({
  members,
  customTemplates = [],
  onApplyTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
}: ChoreTemplatesBarProps) {
  const [editingTemplate, setEditingTemplate] = useState<{
    template: ChoreTemplate;
    isStaticDefault: boolean;
  } | null>(null);

  const customIds = new Set(customTemplates.map((t) => t.id));
  const templates = [...customTemplates, ...CHORE_TEMPLATES];

  function findMember(assigneeId: string) {
    if (!assigneeId || assigneeId === "any") return undefined;
    return members.find((m) => m.id === assigneeId);
  }

  function assigneeLabel(assigneeId: string) {
    if (assigneeId === "any") return "Alle";
    const member = findMember(assigneeId);
    if (!member) return assigneeId;
    return member.role === "parent" ? `${member.name} (ohne Konto)` : member.name;
  }

  function handleSaveTemplate(updated: ChoreTemplate) {
    onSaveCustomTemplate?.(updated);
    setEditingTemplate(null);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Vorlagen-Katalog</h2>
          <p className="text-xs text-slate-400">
            Vorlagen anlegen, bearbeiten oder als eigene Kopie für Zimmer, Flur, Küche und Bad sichern.
          </p>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {templates.map((tpl) => {
          const isCustom = customIds.has(tpl.id);
          const assignee = findMember(tpl.assigneeId);
          const isParentAssignee = assignee?.role === "parent";

          const rewardParts: string[] = [];
          if (!isParentAssignee) {
            if (tpl.rewardType === "screen_time_min" || tpl.rewardType === "both") {
              if (tpl.screenTimeMin > 0) rewardParts.push(`${tpl.screenTimeMin} Min.`);
            }
            if (tpl.rewardType === "money_eur" || tpl.rewardType === "both") {
              if (tpl.moneyEur > 0) {
                rewardParts.push(`${tpl.moneyEur.toFixed(2).replace(".", ",")} €`);
              }
            }
          }

          return (
            <div
              key={tpl.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                    {tpl.area}
                  </span>
                  {isCustom && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                      Eigene
                    </span>
                  )}
                  <span className="text-slate-500">{CADENCE_LABEL[tpl.cadence]}</span>
                  <span className="text-slate-500">· {assigneeLabel(tpl.assigneeId)}</span>
                </div>
                <p className="truncate text-sm font-medium text-slate-100">{tpl.title}</p>
                <p className="line-clamp-2 text-xs text-slate-400">{tpl.description}</p>
                {isParentAssignee ? (
                  <p className="text-[11px] text-slate-400">Ohne Guthaben</p>
                ) : (
                  rewardParts.length > 0 && (
                    <p className="text-[11px] text-emerald-400">
                      Belohnung: {rewardParts.join(" + ")}
                    </p>
                  )
                )}
              </div>

              <div className="flex shrink-0 flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => onApplyTemplate(tpl)}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                >
                  Anlegen
                </button>
                {onSaveCustomTemplate && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTemplate({
                        template: tpl,
                        isStaticDefault: !isCustom,
                      })
                    }
                    className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-slate-500 hover:text-white"
                  >
                    {isCustom ? "Bearbeiten" : "Klonen"}
                  </button>
                )}
                {isCustom && onDeleteCustomTemplate && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomTemplate(tpl.id)}
                    className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
                  >
                    Entfernen
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {editingTemplate && (
        <EditTemplateModal
          key={`${editingTemplate.template.id}-${editingTemplate.isStaticDefault ? "clone" : "edit"}`}
          template={editingTemplate.template}
          members={members}
          isStaticDefault={editingTemplate.isStaticDefault}
          onSave={handleSaveTemplate}
          onClose={() => setEditingTemplate(null)}
        />
      )}
    </section>
  );
}