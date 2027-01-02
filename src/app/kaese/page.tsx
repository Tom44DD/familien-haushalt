"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function KaeseRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/einkaufen?tab=cheese");
  }, [router]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 text-sm text-slate-400">
      Weiterleitung zum Käse-Tracker…
    </main>
  );
}