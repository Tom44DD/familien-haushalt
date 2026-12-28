// src/app/immobilien/neu/page.tsx
import { JournalEntryForm } from "@/components/immo/JournalEntryForm";

export const dynamic = "force-dynamic";

export default function NeueBuchungPage() {
  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <span className="inline-flex rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
          Warthaer Str. 14 · WE 14
        </span>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
          Neue Buchung erfassen
        </h1>
        <p className="text-sm text-slate-400">
          Einnahmen und Ausgaben direkt für Warthaer Str. 14, WE 14 verbuchen.
        </p>
      </div>
      <JournalEntryForm />
    </section>
  );
}