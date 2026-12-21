"use client";

import { useMemo, useState } from "react";
import { ActivityCategory, ActivityLogEntry } from "@/types/household";

type ActivityLogListProps = {
  entries: ActivityLogEntry[];
};

const CATEGORY_LABEL: Record<ActivityCategory | "all", string> = {
  all: "Alle",
  task: "Aufgaben",
  reward: "Wünsche",
  system: "System",
};

const CATEGORY_BADGE: Record<ActivityCategory, string> = {
  task: "bg-sky-500/15 text-sky-300",
  reward: "bg-amber-500/15 text-amber-300",
  system: "bg-emerald-500/15 text-emerald-300",
};

function formatBerlinTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("de-DE", {
      timeZone: "Europe/Berlin",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ActivityLogList({ entries }: ActivityLogListProps) {
  const [filter, setFilter] = useState<ActivityCategory | "all">("all");
  const [expanded, setExpanded] = useState(false);

  const filtered = useMemo(
    () =>
      entries.filter((e) => (filter === "all" ? true : e.category === filter)),
    [entries, filter]
  );

  const visible = expanded ? filtered : filtered.slice(0, 8);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-100">Verlauf & Audit-Log</h2>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "task", "reward", "system"] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                filter === cat
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {CATEGORY_LABEL[cat]}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="py-2 text-xs text-slate-400">
          Noch keine Einträge für diesen Filter vorhanden.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {visible.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${CATEGORY_BADGE[entry.category]}`}
                >
                  {CATEGORY_LABEL[entry.category]}
                </span>
                <span className="font-medium text-slate-200">{entry.actorName}:</span>
                <span className="text-slate-300">{entry.message}</span>
              </div>
              <span className="shrink-0 text-[11px] text-slate-500">
                {formatBerlinTimestamp(entry.timestamp)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {filtered.length > 8 && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="text-xs text-slate-400 underline hover:text-slate-200"
          >
            {expanded
              ? "Weniger anzeigen"
              : `Alle ${filtered.length} Einträge anzeigen`}
          </button>
        </div>
      )}
    </section>
  );
}