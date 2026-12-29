"use client";

export type CelebrationVariant = "daily" | "streak_milestone" | "streak_completed";

type DailyCompletionModalProps = {
  open: boolean;
  variant?: CelebrationVariant;
  childName?: string;
  completedCount?: number;
  skippedCount?: number;
  streakTitle?: string;
  streakCount?: number;
  targetDays?: number;
  rewardText?: string;
  onClose: () => void;
};

export function DailyCompletionModal({
  open,
  variant = "daily",
  childName = "Mia",
  completedCount = 0,
  skippedCount = 0,
  streakTitle,
  streakCount = 0,
  targetDays,
  rewardText,
  onClose,
}: DailyCompletionModalProps) {
  if (!open) return null;

  const isStreak = variant !== "daily";
  const isCompleted = variant === "streak_completed";
  const taskWord = completedCount === 1 ? "Aufgabe" : "Aufgaben";
  const dayWord = streakCount === 1 ? "Tag" : "Tage";

  const eyebrow = isCompleted
    ? "Streak geschafft"
    : variant === "streak_milestone"
      ? "Streak-Etappe geschafft"
      : "Tagesziel geschafft";

  const message = isStreak
    ? `${streakTitle ? `„${streakTitle}“: ` : ""}${
        isCompleted
          ? `Alle ${targetDays ?? streakCount} Tage sind geschafft!`
          : `${streakCount} ${dayWord}${targetDays ? ` von ${targetDays}` : ""} in Folge geschafft!`
      }${rewardText ? ` Bonus: ${rewardText}.` : ""}`
    : `Toll gemacht – alle ${completedCount} ${taskWord} für heute sind erledigt${
        skippedCount > 0 ? ` (${skippedCount} heute ausgesetzt)` : ""
      }.`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-done-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-emerald-500/40 bg-slate-900 p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-emerald-500/10 ring-1 ring-emerald-500/30">
          <svg
            viewBox="0 0 96 96"
            className="h-20 w-20"
            aria-hidden="true"
          >
            {/* Krone */}
            <path
              d="M28 30 L34 16 L48 26 L62 16 L68 30 Z"
              fill="#fbbf24"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {/* Katzenkopf */}
            <path
              d="M24 36 L32 52 A22 20 0 1 0 64 52 L72 36 L58 42 Q48 40 38 42 Z"
              fill="#f8fafc"
            />
            {/* Augen */}
            <path
              d="M36 56 Q40 51 44 56"
              fill="none"
              stroke="#0f172a"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M52 56 Q56 51 60 56"
              fill="none"
              stroke="#0f172a"
              strokeWidth="3"
              strokeLinecap="round"
            />
            {/* Nase & Grinsen */}
            <polygon points="48,60 45,64 51,64" fill="#fb7185" />
            <path
              d="M42 67 Q48 73 54 67"
              fill="none"
              stroke="#0f172a"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Konfetti */}
            <circle cx="18" cy="28" r="3" fill="#34d399" />
            <circle cx="78" cy="30" r="3" fill="#38bdf8" />
            <rect x="74" y="66" width="6" height="6" rx="1" fill="#fbbf24" />
            <rect x="16" y="64" width="6" height="6" rx="1" fill="#f472b6" />
          </svg>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold tracking-wider text-emerald-300 uppercase">
            {eyebrow}
          </p>
          <h3 id="daily-done-title" className="text-xl font-bold text-slate-100">
            Glückwunsch, {childName}!
          </h3>
          <p className="text-sm text-slate-300">{message}</p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          Super, danke!
        </button>
      </div>
    </div>
  );
}