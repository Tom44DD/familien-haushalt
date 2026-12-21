"use client";

type AuthGateProps = {
  username: string;
  password: string;
  error: string;
  loading: boolean;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
};

export function AuthGate({
  username,
  password,
  error,
  loading,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
}: AuthGateProps) {
  return (
    <main className="mx-auto flex min-h-[75vh] max-w-sm items-center px-4">
      <form
        onSubmit={onSubmit}
        className="w-full space-y-4 rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl"
      >
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-100">Familien-Haushalt</h1>
          <p className="text-xs text-slate-400">
            Mit Benutzername und Kennwort anmelden.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="login-username" className="block text-xs text-slate-300">
            Benutzername
          </label>
          <input
            id="login-username"
            type="text"
            autoComplete="username"
            required
            value={username}
            onChange={(e) => onUsernameChange(e.target.value)}
            placeholder="z. B. tom, romina oder mia"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="login-password" className="block text-xs text-slate-300">
            Kennwort
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400"
          />
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
        >
          {loading ? "Anmeldung läuft..." : "Anmelden"}
        </button>
      </form>
    </main>
  );
}