"use client";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export type PushToggleState =
  | "unsupported"
  | "denied"
  | "subscribed"
  | "unsubscribed";

export async function getPushSubscriptionState(): Promise<PushToggleState> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return "unsupported";
  }

  if (Notification.permission === "denied") {
    return "denied";
  }

  const registration = await navigator.serviceWorker.getRegistration("/sw.js");
  if (!registration) return "unsubscribed";

  const existing = await registration.pushManager.getSubscription();
  return existing ? "subscribed" : "unsubscribed";
}

export async function subscribePushForMember(params: {
  memberId: string;
  role: "parent" | "child";
  vapidPublicKey: string;
  accessToken?: string | null;
}): Promise<{ ok: boolean; reason?: "unsupported" | "denied" | "error" }> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return { ok: false, reason: "unsupported" };
  }

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();

  if (permission !== "granted") {
    return { ok: false, reason: "denied" };
  }

  const registration = await navigator.serviceWorker.register("/sw.js");
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(params.vapidPublicKey),
    }));

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.accessToken) {
    headers.Authorization = `Bearer ${params.accessToken}`;
  }

  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers,
    body: JSON.stringify({
      action: "subscribe",
      memberId: params.memberId,
      role: params.role,
      subscription: subscription.toJSON(),
    }),
  });

  if (!res.ok) {
    return { ok: false, reason: "error" };
  }

  return { ok: true };
}

export async function unsubscribePushForMember(params: {
  memberId: string;
  role: "parent" | "child";
  accessToken?: string | null;
}): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return false;
  }

  const registration = await navigator.serviceWorker.getRegistration("/sw.js");
  const existing = await registration?.pushManager.getSubscription();
  const endpoint = existing?.endpoint;

  if (existing) {
    await existing.unsubscribe().catch(() => {});
  }

  if (endpoint) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (params.accessToken) {
      headers.Authorization = `Bearer ${params.accessToken}`;
    }

    await fetch("/api/push/subscribe", {
      method: "POST",
      headers,
      body: JSON.stringify({
        action: "unsubscribe",
        memberId: params.memberId,
        role: params.role,
        endpoint,
      }),
    }).catch(() => {});
  }

  return true;
}