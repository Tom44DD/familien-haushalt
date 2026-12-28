import { JournalEntryForm } from "@/components/immo/JournalEntryForm";

export default function NeueBuchungPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Neue Buchung erfassen</h1>
        <p className="text-sm text-slate-400">
          Einnahmen und Ausgaben direkt für Warthaer Str. 14, WE 14 verbuchen.
        </p>
      </div>
      <JournalEntryForm />
    </section>
  );
}