import { HouseholdMember } from "@/types/household";

export function ScreenTimeBar({
  child,
  onRequest,
}: {
  child: HouseholdMember;
  onRequest: (minutes: number) => void;
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="text-sm">
        <span className="font-semibold">Bonus-Bildschirmzeit einlösen:</span>{" "}
        <span className="text-slate-400">
          Verfügbar für {child.name}: {child.screenTimeBalanceMin} Min.
        </span>
      </div>
      <div className="flex gap-2">
        {[15, 30].map((mins) => (
          <button
            key={mins}
            type="button"
            disabled={child.screenTimeBalanceMin < mins}
            onClick={() => onRequest(mins)}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-medium text-emerald-300 hover:bg-slate-700 disabled:opacity-40"
          >
            -{mins} Min. anfordern
          </button>
        ))}
      </div>
    </section>
  );
}