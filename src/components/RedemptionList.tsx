import { RewardRedemption } from "@/types/household";

export function RedemptionList({
  redemptions,
  isParent,
  onFulfill,
}: {
  redemptions: RewardRedemption[];
  isParent: boolean;
  onFulfill: (id: string) => void;
}) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-lg font-semibold">Einlösungen &amp; Wünsche</h2>
      {redemptions.length === 0 ? (
        <p className="text-sm text-slate-500">Noch keine Einlösungen.</p>
      ) : (
        <div className="space-y-2">
          {redemptions.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-sm"
            >
              <div>
                <span className="font-medium">{r.label}</span>{" "}
                <span className="text-xs text-slate-400">
                  ({r.status === "requested" ? "Offen" : "Erledigt"})
                </span>
              </div>
              {r.status === "requested" && isParent && (
                <button
                  type="button"
                  onClick={() => onFulfill(r.id)}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                >
                  Bestätigen
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}