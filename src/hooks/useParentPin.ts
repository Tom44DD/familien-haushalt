"use client";

import { useCallback, useRef, useState } from "react";

const PIN_HASH_KEY = "familien_haushalt_parent_pin_hash_v1";
const PARENT_UNLOCK_KEY = "familien_haushalt_parent_unlocked_v1";

export type PinModalMode = "setup" | "verify" | null;

function readInitialPinHash(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(PIN_HASH_KEY);
  } catch {
    return null;
  }
}

function readInitialParentUnlocked(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(PARENT_UNLOCK_KEY) === "1";
  } catch {
    return false;
  }
}

async function hashPin(pin: string): Promise<string> {
  const encoded = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function useParentPin(onUnlockSuccess?: (memberId: string) => void) {
  const [pinHash, setPinHash] = useState<string | null>(readInitialPinHash);
  const [parentUnlocked, setParentUnlocked] = useState<boolean>(
    readInitialParentUnlocked
  );
  const [pendingMemberId, setPendingMemberId] = useState<string | null>(null);
  const [pinModalMode, setPinModalMode] = useState<PinModalMode>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const openPinForMember = useCallback(
    (memberId: string) => {
      setPendingMemberId(memberId);
      setPinInput("");
      setPinError(null);
      setPinModalMode(pinHash ? "verify" : "setup");
    },
    [pinHash]
  );

  const closePinModal = useCallback(() => {
    setPinModalMode(null);
    setPendingMemberId(null);
    setPinInput("");
    setPinError(null);
  }, []);

  const resetPinToSetup = useCallback(() => {
    setPinHash(null);
    setParentUnlocked(false);
    setPinInput("");
    setPinError(null);
    setPinModalMode("setup");
    try {
      window.localStorage.removeItem(PIN_HASH_KEY);
      window.sessionStorage.removeItem(PARENT_UNLOCK_KEY);
    } catch {
      // Ignorieren bei Storage-Restriktionen
    }
  }, []);

  const lockParentMode = useCallback(() => {
    setParentUnlocked(false);
    try {
      window.sessionStorage.removeItem(PARENT_UNLOCK_KEY);
    } catch {
      // Ignorieren bei Storage-Restriktionen
    }
  }, []);

  const submitPin = useCallback(async () => {
    if (submittingRef.current) return;
    const normalized = pinInput.trim();
    if (!/^\d{4,8}$/.test(normalized)) {
      setPinError("Bitte 4 bis 8 Ziffern eingeben.");
      return;
    }

    submittingRef.current = true;
    try {
      const digest = await hashPin(normalized);

      if (pinModalMode === "setup") {
        setPinHash(digest);
        setParentUnlocked(true);
        try {
          window.localStorage.setItem(PIN_HASH_KEY, digest);
          window.sessionStorage.setItem(PARENT_UNLOCK_KEY, "1");
        } catch {
          // Ignorieren bei Storage-Restriktionen
        }
        const targetId = pendingMemberId;
        closePinModal();
        if (targetId) onUnlockSuccess?.(targetId);
        return;
      }

      if (digest !== pinHash) {
        setPinError("PIN ist nicht korrekt.");
        return;
      }

      setParentUnlocked(true);
      try {
        window.sessionStorage.setItem(PARENT_UNLOCK_KEY, "1");
      } catch {
        // Ignorieren bei Storage-Restriktionen
      }
      const targetId = pendingMemberId;
      closePinModal();
      if (targetId) onUnlockSuccess?.(targetId);
    } finally {
      submittingRef.current = false;
    }
  }, [
    closePinModal,
    onUnlockSuccess,
    pendingMemberId,
    pinHash,
    pinInput,
    pinModalMode,
  ]);

  return {
    pinHash,
    parentUnlocked,
    pinModalMode,
    pinInput,
    pinError,
    setPinInput,
    openPinForMember,
    closePinModal,
    resetPinToSetup,
    lockParentMode,
    submitPin,
  };
}