"use client";

type AuthGateProps = {
  email: string;
  password: string;
  error: string;
  loading: boolean;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
};

export function AuthGate({
  email,
  password,
  error,
  loading,
  onEmailChange,
  onPasswordChange,
  onSubmit,
}: AuthGateProps) {
  return (
    <main className="mx-auto flex min-h-[75vh] max-w-md items-center justify-center px-4">
      <form
        onSubmit={onSubmit}
        className="w-full space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6"
      >
        <div>
          <h1 className="text-xl font-bold tracking-tight">Familien-Haushalt</h1>
          <p className="mt-1 text-sm text-slate-400">
            Bitte mit einem freigeschalteten Eltern-Account anmelden.
          </p>
        </div>

        <div className="space-y-3">
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="E-Mail-Adresse"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            autoComplete="current-password"
            placeholder="Passwort"
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {loading ? "Melde an..." : "Anmelden"}
        </button>
      </form>
    </main>
  );
}