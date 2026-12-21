"use client";

import { CHORE_TEMPLATES, ChoreTemplate } from "@/data/choreTemplates";
import { Cadence, HouseholdMember } from "@/types/household";

type ChoreTemplatesBarProps = {
  members: HouseholdMember[];
  onApplyTemplate: (template: ChoreTemplate) => void;
};

const CADENCE_LABEL: Record<Cadence, string> = {
  once: "Einmalig",
  daily: "Täglich",
  weekly: "Wöchentlich",
  monthly: "Monatlich",
};

export function ChoreTemplatesBar({
  members,
  onApplyTemplate,
}: ChoreTemplatesBarProps) {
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

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Vorlagen-Katalog</h2>
          <p className="text-xs text-slate-400">
            Standard-Aufgaben für Zimmer, Flur, Küche und Bad mit einem Klick anlegen.
          </p>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {CHORE_TEMPLATES.map((tpl) => {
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

              <button
                type="button"
                onClick={() => onApplyTemplate(tpl)}
                className="shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
              >
                Anlegen
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}