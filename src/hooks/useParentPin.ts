"use client";

import { useCallback, useEffect, useState } from "react";

const PIN_HASH_KEY = "familien_haushalt_pin_hash_v1";
const PARENT_UNLOCK_KEY = "familien_haushalt_parent_unlocked_v1";

async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(pin);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function useParentPin(onUnlockSuccess?: (memberId: string) => void) {
  const [pinHash, setPinHash] = useState<string | null>(null);
  const [parentUnlocked, setParentUnlocked] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<"setup" | "unlock" | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedHash = window.localStorage.getItem(PIN_HASH_KEY);
      if (savedHash) setPinHash(savedHash);
      setParentUnlocked(window.sessionStorage.getItem(PARENT_UNLOCK_KEY) === "1");
    } catch {
      // Ignorieren bei Storage-Restriktionen
    }
  }, []);

  const openPinForMember = useCallback(
    (memberId: string) => {
      setPendingUserId(memberId);
      setPinInput("");
      setPinError("");
      setPinModalMode(pinHash ? "unlock" : "setup");
    },
    [pinHash]
  );

  const closePinModal = useCallback(() => {
    setPinModalMode(null);
    setPinInput("");
    setPinError("");
  }, []);

  const resetPinToSetup = useCallback(() => {
    try {
      window.localStorage.removeItem(PIN_HASH_KEY);
      window.sessionStorage.removeItem(PARENT_UNLOCK_KEY);
    } catch {
      // Ignorieren bei Storage-Restriktionen
    }
    setPinHash(null);
    setParentUnlocked(false);
    setPinInput("");
    setPinError("");
    setPinModalMode("setup");
  }, []);

  const submitPin = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const cleaned = pinInput.trim();
      if (!/^\d{4}$/.test(cleaned)) {
        setPinError("Bitte genau 4 Ziffern eingeben.");
        return;
      }

      const digest = await hashPin(cleaned);

      if (pinModalMode === "setup") {
        window.localStorage.setItem(PIN_HASH_KEY, digest);
        window.sessionStorage.setItem(PARENT_UNLOCK_KEY, "1");
        setPinHash(digest);
        setParentUnlocked(true);
        if (pendingUserId) onUnlockSuccess?.(pendingUserId);
        closePinModal();
        return;
      }

      if (digest !== pinHash) {
        setPinError("Falscher PIN.");
        return;
      }

      window.sessionStorage.setItem(PARENT_UNLOCK_KEY, "1");
      setParentUnlocked(true);
      if (pendingUserId) onUnlockSuccess?.(pendingUserId);
      closePinModal();
    },
    [pinInput, pinModalMode, pinHash, pendingUserId, onUnlockSuccess, closePinModal]
  );

  const lockParentMode = useCallback(() => {
    window.sessionStorage.removeItem(PARENT_UNLOCK_KEY);
    setParentUnlocked(false);
  }, []);

  return {
    parentUnlocked,
    pinModalMode,
    pinInput,
    setPinInput,
    pinError,
    openPinForMember,
    closePinModal,
    resetPinToSetup,
    submitPin,
    lockParentMode,
  };
}