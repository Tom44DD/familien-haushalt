"use client";

import { useState } from "react";
import { RewardRedemption } from "@/types/household";

type RedemptionListProps = {
  redemptions: RewardRedemption[];
  isParent: boolean;
  onFulfill: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  onRevertFulfilled?: (id: string) => void;
  onDelete?: (id: string) => void;
};

function formatAmount(r: RewardRedemption): string {
  if (r.type === "screen_time_min") {
    return `${Math.round(r.amount)} Min.`;
  }
  return `${Number(r.amount).toFixed(2).replace(".", ",")} €`;
}

export function RedemptionList({
  redemptions,
  isParent,
  onFulfill,
  onReject,
  onRevertFulfilled,
  onDelete,
}: RedemptionListProps) {
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function startReject(id: string) {
    setConfirmDeleteId(null);
    setRejectingId(id);
    setReason("");
  }

  function submitReject(id: string) {
    const trimmed = reason.trim() || "Aktuell nicht möglich";
    onReject(id, trimmed);
    setRejectingId(null);
    setReason("");
  }

  function confirmDelete(id: string) {
    if (!onDelete) return;
    onDelete(id);
    setConfirmDeleteId(null);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-100">Einlösungen & Auszahlungen</h2>
        <p className="text-xs text-slate-400">
          Offene Wünsche freigeben, ablehnen, Auszahlungen rückgängig machen oder Einträge löschen.
        </p>
      </div>

      {redemptions.length === 0 ? (
        <p className="text-xs text-slate-400">Noch keine Einlösungen vorhanden.</p>
      ) : (
        <div className="space-y-2">
          {redemptions.map((item) => {
            const isConfirmingDelete = confirmDeleteId === item.id;
            const isRejecting = rejectingId === item.id;

            return (
              <div
                key={item.id}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium text-slate-100">
                        {item.label}
                      </p>
                      <span className="text-xs text-slate-400">
                        ({formatAmount(item)})
                      </span>
                      {item.status === "requested" && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                          Offen
                        </span>
                      )}
                      {item.status === "fulfilled" && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          Ausgezahlt
                        </span>
                      )}
                      {item.status === "rejected" && (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300">
                          Abgelehnt
                        </span>
                      )}
                    </div>
                    {item.status === "rejected" && item.rejectionReason && (
                      <p className="text-xs text-rose-300/80">
                        Grund: {item.rejectionReason}
                      </p>
                    )}
                  </div>

                  {isParent && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.status === "requested" && (
                        <>
                          <button
                            type="button"
                            onClick={() => onFulfill(item.id)}
                            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                          >
                            Auszahlen
                          </button>
                          <button
                            type="button"
                            onClick={() => startReject(item.id)}
                            className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
                          >
                            Ablehnen
                          </button>
                        </>
                      )}

                      {item.status === "fulfilled" && onRevertFulfilled && (
                        <button
                          type="button"
                          onClick={() => onRevertFulfilled(item.id)}
                          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-500/20"
                        >
                          Auszahlung rückgängig
                        </button>
                      )}

                      {onDelete && !isConfirmingDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingId(null);
                            setConfirmDeleteId(item.id);
                          }}
                          className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                        >
                          Löschen
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isParent && isRejecting && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Grund (optional)"
                      className="min-w-[180px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => submitReject(item.id)}
                      className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-400"
                    >
                      Ablehnen & erstatten
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectingId(null)}
                      className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300"
                    >
                      Abbrechen
                    </button>
                  </div>
                )}

                {isParent && isConfirmingDelete && onDelete && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs">
                    <span className="text-rose-200">
                      {item.status === "requested"
                        ? "Eintrag löschen und Guthaben an das Kind erstatten?"
                        : "Eintrag endgültig löschen?"}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => confirmDelete(item.id)}
                        className="rounded-lg bg-rose-500 px-3 py-1 font-medium text-white hover:bg-rose-400"
                      >
                        Ja, löschen
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-300"
                      >
                        Abbrechen
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}