"use client";

import { useEffect, useState } from "react";
import { addDaysToDateKey, getBerlinTodayKey } from "@/lib/streakPause";

interface StreakPauseModalProps {
  open: boolean;
  title?: string;
  description?: string;
  initialReason?: string;
  initialUntil?: string;
  onClose: () => void;
  onConfirm: (reason: string, pausedUntil?: string) => void;
}

export function StreakPauseModal({
  open,
  title = "Alle Streaks pausieren",
  description,
  initialReason = "Urlaub",
  initialUntil = "",
  onClose,
  onConfirm,
}: StreakPauseModalProps) {
  const todayKey = getBerlinTodayKey();
  const [reason, setReason] = useState(() => initialReason.trim() || "Urlaub");
  const [until, setUntil] = useState(() => initialUntil.trim());
  const [prevOpen, setPrevOpen] = useState(open);

  if (open && !prevOpen) {
    setPrevOpen(true);
    setReason(initialReason.trim() || "Urlaub");
    setUntil(initialUntil.trim());
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const trimmedUntil = until.trim();
  const isUntilInPast = Boolean(trimmedUntil && trimmedUntil < todayKey);

  function handleConfirm() {
    if (isUntilInPast) return;
    const normalizedReason = reason.trim() || "Urlaub";
    onConfirm(normalizedReason, trimmedUntil || undefined);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="streak-pause-modal-title"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-5">
        <div className="flex items-center justify-between">
          <h3
            id="streak-pause-modal-title"
            className="text-base font-semibold text-slate-100"
          >
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            Schließen
          </button>
        </div>

        {description && (
          <p className="text-xs text-slate-400">{description}</p>
        )}

        <label className="block space-y-1 text-sm">
          <span className="text-xs text-slate-300">Grund / Notiz</span>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="z. B. Urlaub, Klassenfahrt, krank"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
          />
        </label>

        <div className="space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-300">
              Pausieren bis (optional)
            </span>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setUntil(addDaysToDateKey(todayKey, 3))}
                className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                +3 Tage
              </button>
              <button
                type="button"
                onClick={() => setUntil(addDaysToDateKey(todayKey, 7))}
                className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                +7 Tage
              </button>
              <button
                type="button"
                onClick={() => setUntil("")}
                className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800"
              >
                Offen
              </button>
            </div>
          </div>
          <input
            type="date"
            min={todayKey}
            value={until}
            onChange={(e) => setUntil(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
          />
          {isUntilInPast && (
            <p className="text-[11px] text-rose-300">
              Das Enddatum darf nicht vor heute ({todayKey}) liegen.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isUntilInPast}
            className="rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Pause aktivieren
          </button>
        </div>
      </div>
    </div>
  );
}