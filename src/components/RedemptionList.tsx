"use client";

import { useState } from "react";
import { RewardRedemption } from "@/types/household";

type RedemptionListProps = {
  redemptions: RewardRedemption[];
  isParent: boolean;
  onFulfill: (id: string) => void;
  onReject: (id: string, reason: string) => void;
};

export function RedemptionList({
  redemptions,
  isParent,
  onFulfill,
  onReject,
}: RedemptionListProps) {
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  function submitReject(id: string) {
    onReject(id, reason.trim() || "Aktuell nicht möglich.");
    setRejectingId(null);
    setReason("");
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <h2 className="text-sm font-semibold text-slate-100">Einlösungen & Auszahlungen</h2>

      {redemptions.length === 0 ? (
        <p className="py-2 text-xs text-slate-400">Noch keine Einlösungen angefragt.</p>
      ) : (
        <ul className="space-y-2">
          {redemptions.map((item) => {
            const isRequested = item.status === "requested";
            const isFulfilled = item.status === "fulfilled";
            const isRejected = item.status === "rejected";

            return (
              <li
                key={item.id}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">
                        {item.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          isFulfilled
                            ? "bg-emerald-500/20 text-emerald-300"
                            : isRejected
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {isFulfilled
                          ? "Ausgezahlt"
                          : isRejected
                          ? "Abgelehnt"
                          : "Offen"}
                      </span>
                    </div>
                    {isRejected && item.rejectionReason && (
                      <p className="text-xs text-rose-300/90">
                        Grund: {item.rejectionReason} (Guthaben erstattet)
                      </p>
                    )}
                  </div>

                  {isParent && isRequested && rejectingId !== item.id && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onFulfill(item.id)}
                        className="rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        Auszahlen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingId(item.id);
                          setReason("");
                        }}
                        className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                      >
                        Ablehnen
                      </button>
                    </div>
                  )}
                </div>

                {isParent && isRequested && rejectingId === item.id && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Grund für Ablehnung (optional)"
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-rose-400"
                    />
                    <button
                      type="button"
                      onClick={() => submitReject(item.id)}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      Bestätigen
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectingId(null)}
                      className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                    >
                      Abbrechen
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}