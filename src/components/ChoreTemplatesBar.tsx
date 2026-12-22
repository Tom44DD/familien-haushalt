"use client";

import { useMemo, useState } from "react";
import type { ChoreArea, ChoreTemplate } from "@/data/choreTemplates";
import { CHORE_TEMPLATES } from "@/data/choreTemplates";
import type { Cadence, FamilyMember, RewardType } from "@/types/household";

interface ChoreTemplatesBarProps {
  members: FamilyMember[];
  customTemplates?: ChoreTemplate[];
  hiddenTemplateIds?: string[];
  deletedTemplateIds?: string[];
  onApplyTemplate: (template: ChoreTemplate) => void;
  onSaveCustomTemplate?: (template: ChoreTemplate) => void;
  onDeleteCustomTemplate?: (templateId: string) => void;
  onDeleteTemplate?: (templateId: string) => void;
  onHideTemplate?: (templateId: string) => void;
  defaultExpanded?: boolean;
}

type CategoryGroupKey = "cat" | "mia" | "parents" | "all";

interface CategoryGroup {
  key: CategoryGroupKey;
  label: string;
  order: number;
  items: ChoreTemplate[];
}

const CADENCE_LABEL: Record<Cadence, string> = {
  once: "Einmalig",
  daily: "Täglich",
  weekly: "Wöchentlich",
  monthly: "Monatlich",
};

const AREAS: ChoreArea[] = [
  "Zimmer",
  "Küche",
  "Bad",
  "Wohnzimmer",
  "Flur",
  "Haushalt",
  "Büro",
  "Draußen",
];

function classifyGroup(template: ChoreTemplate): CategoryGroupKey {
  const haystack = `${template.id} ${template.title} ${template.description}`.toLowerCase();
  if (
    haystack.includes("katze") ||
    haystack.includes("katzen") ||
    template.id.includes("katze")
  ) {
    return "cat";
  }
  if (template.assigneeId === "any") {
    return "all";
  }
  if (template.assigneeId === "tom" || template.assigneeId === "romina") {
    return "parents";
  }
  return "mia";
}

function formatReward(template: ChoreTemplate): string {
  const parts: string[] = [];
  if (
    (template.rewardType === "screen_time_min" || template.rewardType === "both") &&
    template.screenTimeMin > 0
  ) {
    parts.push(`${template.screenTimeMin} Min.`);
  }
  if (
    (template.rewardType === "money_eur" || template.rewardType === "both") &&
    template.moneyEur > 0
  ) {
    parts.push(
      new Intl.NumberFormat("de-DE", {
        style: "currency",
        currency: "EUR",
      }).format(template.moneyEur)
    );
  }
  return parts.length > 0 ? parts.join(" + ") : "Ohne Guthaben";
}

function formatStreakBadge(template: ChoreTemplate): string | null {
  if (!template.streak?.enabled) return null;
  const target = Math.max(1, template.streak.targetDays ?? 7);
  return `Streak ${target}d`;
}

export function ChoreTemplatesBar({
  members,
  customTemplates = [],
  hiddenTemplateIds = [],
  deletedTemplateIds = [],
  onApplyTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  onDeleteTemplate,
  onHideTemplate,
  defaultExpanded = false,
}: ChoreTemplatesBarProps) {
  const [sectionOpen, setSectionOpen] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Record<CategoryGroupKey, boolean>>({
    cat: defaultExpanded,
    mia: defaultExpanded,
    parents: defaultExpanded,
    all: defaultExpanded,
  });
  const [editingTemplate, setEditingTemplate] = useState<ChoreTemplate | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    map.set("any", "Für alle");
    for (const m of members) {
      map.set(m.id, m.name);
    }
    return map;
  }, [members]);

  const customIdSet = useMemo(
    () => new Set(customTemplates.map((t) => t.id)),
    [customTemplates]
  );

  const excludedIdSet = useMemo(
    () => new Set([...hiddenTemplateIds, ...deletedTemplateIds]),
    [hiddenTemplateIds, deletedTemplateIds]
  );

  const groups = useMemo<CategoryGroup[]>(() => {
    const mergedById = new Map<string, ChoreTemplate>();
    for (const tpl of CHORE_TEMPLATES) {
      if (!excludedIdSet.has(tpl.id)) {
        mergedById.set(tpl.id, tpl);
      }
    }
    for (const tpl of customTemplates) {
      if (!excludedIdSet.has(tpl.id)) {
        mergedById.set(tpl.id, tpl);
      }
    }

    const buckets: Record<CategoryGroupKey, ChoreTemplate[]> = {
      cat: [],
      mia: [],
      parents: [],
      all: [],
    };

    for (const tpl of mergedById.values()) {
      buckets[classifyGroup(tpl)].push(tpl);
    }

    const sortFn = (a: ChoreTemplate, b: ChoreTemplate) => {
      const areaDiff = a.area.localeCompare(b.area, "de", { sensitivity: "base" });
      if (areaDiff !== 0) return areaDiff;
      return a.title.localeCompare(b.title, "de", { sensitivity: "base" });
    };

    const result: CategoryGroup[] = [
      { key: "cat", label: "Katze", order: 0, items: [...buckets.cat].sort(sortFn) },
      { key: "mia", label: "Mia", order: 1, items: [...buckets.mia].sort(sortFn) },
      { key: "parents", label: "Eltern", order: 2, items: [...buckets.parents].sort(sortFn) },
      { key: "all", label: "Für alle", order: 3, items: [...buckets.all].sort(sortFn) },
    ];

    return result.filter((g) => g.items.length > 0);
  }, [customTemplates, excludedIdSet]);

  function toggleGroup(key: CategoryGroupKey) {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function setAllGroups(open: boolean) {
    setExpandedGroups({
      cat: open,
      mia: open,
      parents: open,
      all: open,
    });
  }

  function handleStartEdit(template: ChoreTemplate) {
    const isCustom = customIdSet.has(template.id);
    setEditingTemplate({
      ...template,
      id: isCustom ? template.id : `tpl-custom-${Date.now()}`,
      streak: template.streak
        ? { ...template.streak }
        : { enabled: false, count: 0, targetDays: 7 },
    });
  }

  function handleSaveEdit() {
    if (!editingTemplate || !onSaveCustomTemplate) return;
    const trimmedTitle = editingTemplate.title.trim();
    if (!trimmedTitle) return;

    const isParentAssignee =
      editingTemplate.assigneeId === "tom" || editingTemplate.assigneeId === "romina";

    const streakEnabled = Boolean(editingTemplate.streak?.enabled);
    const targetDays = Math.max(1, Math.round(Number(editingTemplate.streak?.targetDays) || 7));

    onSaveCustomTemplate({
      ...editingTemplate,
      title: trimmedTitle,
      description: editingTemplate.description.trim(),
      screenTimeMin: isParentAssignee
        ? 0
        : Math.max(0, Number(editingTemplate.screenTimeMin) || 0),
      moneyEur: isParentAssignee
        ? 0
        : Number(Math.max(0, Number(editingTemplate.moneyEur) || 0).toFixed(2)),
      rewardType: isParentAssignee ? "screen_time_min" : editingTemplate.rewardType,
      streak: {
        enabled: streakEnabled,
        count: Math.max(0, Math.round(Number(editingTemplate.streak?.count) || 0)),
        targetDays,
        lastApprovedDate: editingTemplate.streak?.lastApprovedDate,
      },
    });
    setEditingTemplate(null);
  }

  function handleConfirmDelete(tpl: ChoreTemplate, isCustom: boolean) {
    if (onDeleteTemplate) {
      onDeleteTemplate(tpl.id);
    } else if (isCustom && onDeleteCustomTemplate) {
      onDeleteCustomTemplate(tpl.id);
    } else if (onHideTemplate) {
      onHideTemplate(tpl.id);
    }
    setConfirmDeleteId(null);
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSectionOpen((v) => !v)}
          className="flex items-center gap-2 text-left text-sm font-semibold text-slate-100 hover:text-emerald-300"
        >
          <span>{sectionOpen ? "▾" : "▸"}</span>
          <span>Vorlagen-Katalog</span>
        </button>

        {sectionOpen && (
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setAllGroups(true)}
              className="rounded border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
            >
              Alle auf
            </button>
            <button
              type="button"
              onClick={() => setAllGroups(false)}
              className="rounded border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
            >
              Alle zu
            </button>
          </div>
        )}
      </div>

      {sectionOpen && (
        <div className="mt-4 space-y-3">
          {groups.map((group) => {
            const isOpen = expandedGroups[group.key];
            return (
              <div
                key={group.key}
                className="rounded-lg border border-slate-800/90 bg-slate-950/60"
              >
                <button
                  type="button"
                  onClick={() => toggleGroup(group.key)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-slate-900/60"
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-slate-100">
                    <span className="text-xs text-slate-400">{isOpen ? "▾" : "▸"}</span>
                    <span>{group.label}</span>
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                    {group.items.length}
                  </span>
                </button>

                {isOpen && (
                  <div className="divide-y divide-slate-800/70 border-t border-slate-800/80">
                    {group.items.map((tpl) => {
                      const isCustom = customIdSet.has(tpl.id);
                      const canRemove = Boolean(
                        onDeleteTemplate ||
                          (isCustom && onDeleteCustomTemplate) ||
                          onHideTemplate
                      );
                      const assigneeLabel = memberNameById.get(tpl.assigneeId) ?? tpl.assigneeId;
                      const streakBadge = formatStreakBadge(tpl);
                      const isConfirmingDelete = confirmDeleteId === tpl.id;

                      return (
                        <div
                          key={tpl.id}
                          className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-slate-100">
                                {tpl.title}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                                {tpl.area}
                              </span>
                              <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-slate-400">
                                {CADENCE_LABEL[tpl.cadence]}
                              </span>
                              {streakBadge && (
                                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">
                                  {streakBadge}
                                </span>
                              )}
                              {isCustom && (
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] text-emerald-300">
                                  Eigene Kopie
                                </span>
                              )}
                            </div>
                            {tpl.description && (
                              <p className="text-xs text-slate-400">{tpl.description}</p>
                            )}
                            <p className="text-[11px] text-slate-500">
                              Zuweisung: {assigneeLabel} · {formatReward(tpl)}
                            </p>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onApplyTemplate(tpl)}
                              className="rounded bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                            >
                              Übernehmen
                            </button>

                            {onSaveCustomTemplate && (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(tpl)}
                                className="rounded border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                              >
                                Bearbeiten
                              </button>
                            )}

                            {canRemove &&
                              (isConfirmingDelete ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDelete(tpl, isCustom)}
                                    className="rounded bg-rose-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-rose-400"
                                  >
                                    Wirklich löschen
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                                  >
                                    Abbrechen
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(tpl.id)}
                                  className="rounded border border-rose-500/40 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15"
                                >
                                  Löschen
                                </button>
                              ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editingTemplate && onSaveCustomTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">
                Vorlage bearbeiten
              </h3>
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Schließen
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <label className="block space-y-1">
                <span className="text-xs text-slate-300">Titel</span>
                <input
                  type="text"
                  value={editingTemplate.title}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-300">Beschreibung</span>
                <textarea
                  rows={2}
                  value={editingTemplate.description}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, description: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Bereich</span>
                  <select
                    value={editingTemplate.area}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        area: e.target.value as ChoreArea,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
                  >
                    {AREAS.map((area) => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Kadenz</span>
                  <select
                    value={editingTemplate.cadence}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        cadence: e.target.value as Cadence,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
                  >
                    <option value="once">Einmalig</option>
                    <option value="daily">Täglich</option>
                    <option value="weekly">Wöchentlich</option>
                    <option value="monthly">Monatlich</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Zuweisung</span>
                  <select
                    value={editingTemplate.assigneeId}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        assigneeId: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                    <option value="any">Für alle</option>
                  </select>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Belohnungstyp</span>
                  <select
                    value={editingTemplate.rewardType}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        rewardType: e.target.value as RewardType,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
                  >
                    <option value="screen_time_min">Spielzeit (Min.)</option>
                    <option value="money_eur">Bonus-Geld (€)</option>
                    <option value="both">Beides</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Minuten</span>
                  <input
                    type="number"
                    min={0}
                    value={editingTemplate.screenTimeMin}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        screenTimeMin: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">Euro</span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={editingTemplate.moneyEur}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        moneyEur: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                  />
                </label>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(editingTemplate.streak?.enabled)}
                      onChange={(e) =>
                        setEditingTemplate({
                          ...editingTemplate,
                          streak: {
                            enabled: e.target.checked,
                            count: editingTemplate.streak?.count ?? 0,
                            targetDays: editingTemplate.streak?.targetDays ?? 7,
                            lastApprovedDate: editingTemplate.streak?.lastApprovedDate,
                          },
                        })
                      }
                      className="h-4 w-4 rounded border-slate-700 bg-slate-900"
                    />
                    <span>Streak aktivieren</span>
                  </label>

                  {editingTemplate.streak?.enabled && (
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <span>Ziel (Tage):</span>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={editingTemplate.streak.targetDays ?? 7}
                        onChange={(e) =>
                          setEditingTemplate({
                            ...editingTemplate,
                            streak: {
                              ...editingTemplate.streak!,
                              enabled: true,
                              targetDays: Math.max(1, Number(e.target.value) || 7),
                            },
                          })
                        }
                        className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100"
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Speichern
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}