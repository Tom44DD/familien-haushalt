"use client";

import { useEffect, useState } from "react";
import {
  getPushSubscriptionState,
  type PushToggleState,
  subscribePushForMember,
  unsubscribePushForMember,
} from "@/lib/pushClient";
import type { FamilyMember } from "@/types/household";

type PushToggleButtonProps = {
  activeUser: FamilyMember;
  accessToken?: string | null;
};

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export function PushToggleButton({
  activeUser,
  accessToken,
}: PushToggleButtonProps) {
  const [status, setStatus] = useState<PushToggleState>("unsubscribed");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getPushSubscriptionState().then((s) => {
      if (active) setStatus(s);
    });
    return () => {
      active = false;
    };
  }, [activeUser.id]);

  async function handleToggle() {
    setHint(null);
    if (!VAPID_PUBLIC_KEY) {
      setHint("VAPID-Key fehlt");
      return;
    }

    setBusy(true);
    try {
      if (status === "subscribed") {
        await unsubscribePushForMember({
          memberId: activeUser.id,
          role: activeUser.role,
          accessToken,
        });
        setStatus("unsubscribed");
      } else {
        const result = await subscribePushForMember({
          memberId: activeUser.id,
          role: activeUser.role,
          vapidPublicKey: VAPID_PUBLIC_KEY,
          accessToken,
        });
        if (result.ok) {
          setStatus("subscribed");
        } else if (result.reason === "denied") {
          setStatus("denied");
          setHint("In Browser/OS blockiert");
        } else if (result.reason === "unsupported") {
          setStatus("unsupported");
          setHint("Nicht unterstützt");
        } else {
          setHint("Abo fehlgeschlagen");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || status === "unsupported" || status === "denied";
  const label =
    status === "subscribed"
      ? "Push aktiv"
      : status === "denied"
        ? "Push blockiert"
        : status === "unsupported"
          ? "Kein Push"
          : "Push aktivieren";

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={disabled}
        onClick={() => void handleToggle()}
        title={`Push-Benachrichtigungen für ${activeUser.name}`}
        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
          status === "subscribed"
            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
            : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 disabled:opacity-50"
        }`}
      >
        {busy ? "Speichere..." : label}
      </button>
      {hint && <span className="text-[11px] text-amber-300">{hint}</span>}
    </div>
  );
}