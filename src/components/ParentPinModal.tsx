"use client";

type ParentPinModalProps = {
  mode: "setup" | "unlock";
  pinInput: string;
  pinError: string;
  onPinChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onResetPin: () => void;
  onClose: () => void;
};

export function ParentPinModal({
  mode,
  pinInput,
  pinError,
  onPinChange,
  onSubmit,
  onResetPin,
  onClose,
}: ParentPinModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-5"
      >
        <h2 className="text-lg font-semibold">
          {mode === "setup"
            ? "Eltern-PIN festlegen (4 Ziffern)"
            : "Eltern-Bereich entsperren"}
        </h2>
        <p className="text-xs text-slate-400">
          {mode === "setup"
            ? "Schützt Freigaben, Gutschriften und neue Aufgaben vor versehentlichem Klick."
            : "4-stelligen Eltern-PIN eingeben."}
        </p>
        <input
          type="password"
          inputMode="numeric"
          maxLength={4}
          value={pinInput}
          onChange={(e) => onPinChange(e.target.value.replace(/\D/g, ""))}
          placeholder="••••"
          autoFocus
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-center text-lg tracking-widest"
        />
        {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
        <div className="flex items-center justify-between gap-2">
          {mode === "unlock" ? (
            <button
              type="button"
              onClick={onResetPin}
              className="text-xs text-slate-400 underline hover:text-slate-200"
            >
              PIN zurücksetzen
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-slate-300"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950"
            >
              Bestätigen
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}