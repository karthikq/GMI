"use client";

// Browser-side push plumbing: feature detection, install identity, service
// worker registration, PushManager subscribe/unsubscribe and reconciliation.
// Everything degrades quietly — the site works fine when push is unavailable.
export type PushSupport =
  | "supported"
  | "no-service-worker"
  | "no-push-manager"
  | "no-notifications";

export function detectSupport(): PushSupport {
  if (typeof window === "undefined") return "no-service-worker";
  if (!("serviceWorker" in navigator)) return "no-service-worker";
  if (!("PushManager" in window)) return "no-push-manager";
  if (!("Notification" in window)) return "no-notifications";
  return "supported";
}

// iOS/iPadOS only allow web push from an installed Home Screen web app.
export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const iPadOs =
    navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1;
  return /iPad|iPhone|iPod/.test(ua) || iPadOs;
}

export function isInstalledPwa(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

const INSTALL_KEY = "gmi-install-id";
const DISMISS_KEY = "gmi-push-dismissed";
const CLAIM_TOKEN_KEY = "gmi-push-claim";
// A dismissed opt-in card stays quiet for a week, then may surface again.
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

// Random per-browser-profile identifier. Works as the bearer credential for
// the anonymous inbox — whoever holds this id owns this browser's rows.
export function installId(): string {
  if (typeof localStorage === "undefined") return "";
  let id = localStorage.getItem(INSTALL_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(INSTALL_KEY, id);
  }
  return id;
}

function storedClaimToken(endpoint: string): string | null {
  try {
    const stored = JSON.parse(localStorage.getItem(CLAIM_TOKEN_KEY) ?? "null") as
      | { endpoint?: string; token?: string }
      | null;
    return stored?.endpoint === endpoint && stored.token ? stored.token : null;
  } catch {
    return null;
  }
}

function saveClaimToken(endpoint: string, token: unknown): void {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  try {
    localStorage.setItem(CLAIM_TOKEN_KEY, JSON.stringify({ endpoint, token }));
  } catch {
    // The subscription remains usable; a later register pass can issue a new token.
  }
}

export function wasPromptDismissed(withinMs = DISMISS_COOLDOWN_MS): boolean {
  try {
    const ts = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(ts) && ts > 0 && Date.now() - ts < withinMs;
  } catch {
    return false;
  }
}

export function rememberPromptDismissed(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch { /* private mode */ }
}

export function clearPromptDismissed(): void {
  try {
    localStorage.removeItem(DISMISS_KEY);
  } catch { /* private mode */ }
}

export function permissionState(): NotificationPermission | "unsupported" {
  if (detectSupport() !== "supported") return "unsupported";
  return Notification.permission;
}

export async function hasActiveSubscription(): Promise<boolean> {
  if (detectSupport() !== "supported") return false;
  const registration = await registerServiceWorker();
  const sub = await registration?.pushManager.getSubscription();
  if (!sub) return false;
  const params = new URLSearchParams({ endpoint: sub.endpoint, installId: installId() });
  const response = await fetch(`/api/push/status?${params}`);
  if (!response.ok) throw new Error("Couldn't check this device's notification subscription.");
  const status = (await response.json()) as {
    subscribed: boolean;
    needsResubscribe?: boolean;
  };
  return status.subscribed && !status.needsResubscribe;
}

// Read through a function so TypeScript doesn't carry an earlier narrowing
// into later checks — the permission can change mid-flow after a prompt.
function currentPermission(): NotificationPermission {
  return Notification.permission;
}

function urlB64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

let registrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (detectSupport() === "no-service-worker") return Promise.resolve(null);
  registrationPromise ??= navigator.serviceWorker
    .register("/sw.js", { scope: "/" })
    .catch(() => null);
  return registrationPromise;
}

async function deviceHint(): Promise<{ browser: string; os: string; formFactor: string }> {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet"
      : /Firefox\//.test(ua) ? "Firefox"
        : /Chrome\//.test(ua) ? "Chrome"
          : /Safari\//.test(ua) ? "Safari" : "Other";
  const os = /Windows/.test(ua) ? "Windows"
    : /Android/.test(ua) ? "Android"
      : iPadOsOsCheck() ? "iPadOS"
        : /iPhone|iPad|iPod/.test(ua) ? "iOS"
          : /Mac OS X/.test(ua) ? "macOS"
            : /Linux/.test(ua) ? "Linux" : "Other";
  const formFactor = /Mobi|Android|iPhone/.test(ua) ? "mobile"
    : /iPad|Tablet/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      ? "tablet" : "desktop";
  return { browser, os, formFactor };
}

function iPadOsOsCheck(): boolean {
  return navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1;
}

export type SubscribeResult =
  | { ok: true; endpoint: string }
  | { error: string; code?: "denied" | "unsupported" | "ios-install" };

// True when the browser subscription was created under a different VAPID key
// (e.g. after a key rotation) — sends to it always fail with a 403, so it
// must be re-created rather than reused.
function keyMismatch(sub: PushSubscription, publicKey: string): boolean {
  const current = sub.options?.applicationServerKey;
  if (!current) return false; // older browsers can't compare — rely on the server flag
  const a = new Uint8Array(current as ArrayBuffer);
  const b = urlB64ToUint8Array(publicKey);
  return a.length !== b.length || !a.every((byte, index) => byte === b[index]);
}

// Subscribe this browser for push. Only call this from a real user gesture —
// browsers reject programmatic permission prompts.
export async function subscribe(): Promise<SubscribeResult> {
  if (detectSupport() !== "supported") return { error: "This browser can't receive notifications.", code: "unsupported" };
  if (isIos() && !isInstalledPwa()) {
    return { error: "On iPhone and iPad, add Good Morning Indian to your Home Screen first.", code: "ios-install" };
  }
  if (currentPermission() === "denied") {
    return { error: "Notifications are blocked — enable them in your browser's site settings.", code: "denied" };
  }
  const registration = await registerServiceWorker();
  if (!registration) return { error: "Couldn't prepare notifications on this device.", code: "unsupported" };

  const keyRes = await fetch("/api/push/public-key");
  if (!keyRes.ok) return { error: "Notifications aren't configured on the server." };
  const { publicKey } = (await keyRes.json()) as { publicKey: string };

  let sub: PushSubscription | null = await registration.pushManager.getSubscription();
  if (sub && keyMismatch(sub, publicKey)) {
    // Bound to a rotated VAPID key — the push service will reject every send
    // to it, so drop it and create a fresh one under the current key.
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) {
    try {
      sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToUint8Array(publicKey) as BufferSource,
      });
    } catch {
      return currentPermission() === "denied"
        ? { error: "Notifications are blocked — enable them in your browser's site settings.", code: "denied" }
        : { error: "This device couldn't be subscribed.", code: "unsupported" };
    }
  }

  const json = sub.toJSON();
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      endpoint: sub.endpoint,
      keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
      installId: installId(),
      claimToken: storedClaimToken(sub.endpoint),
      device: await deviceHint(),
    }),
  });
  if (!res.ok) return { error: "Couldn't register this device with the server." };
  const registered = (await res.json()) as { claimToken?: unknown };
  saveClaimToken(sub.endpoint, registered.claimToken);
  return { ok: true, endpoint: sub.endpoint };
}

export async function unsubscribe(): Promise<{ ok: true } | { error: string }> {
  const registration = await registerServiceWorker();
  const sub = await registration?.pushManager.getSubscription();
  if (sub) {
    const json = sub.toJSON();
    await fetch("/api/push/unsubscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        endpoint: sub.endpoint,
        installId: installId(),
        keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
        claimToken: storedClaimToken(sub.endpoint),
      }),
    }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return { ok: true };
}

// Call on every page load while signed in: attaches this browser's
// subscription to the account, and returns whether the link is active.
export async function claimSubscription(): Promise<boolean> {
  const registration = await registerServiceWorker();
  const sub = await registration?.pushManager.getSubscription();
  if (!sub) return false;
  const json = sub.toJSON();
  const res = await fetch("/api/push/claim", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      endpoint: sub.endpoint,
      keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
      claimToken: storedClaimToken(sub.endpoint),
    }),
  }).catch(() => null);
  if (!res?.ok) return false;
  const result = (await res.json()) as { claimToken?: unknown };
  saveClaimToken(sub.endpoint, result.claimToken);
  return true;
}

// Call on sign-out: detaches the subscription from the account so another
// account on the same browser never receives the previous user's alerts.
export async function unclaimSubscription(): Promise<void> {
  const registration = await registerServiceWorker();
  const sub = await registration?.pushManager.getSubscription();
  const json = sub?.toJSON();
  await fetch("/api/push/claim", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      sub
        ? {
            endpoint: sub.endpoint,
            keys: { p256dh: json?.keys?.p256dh, auth: json?.keys?.auth },
            claimToken: storedClaimToken(sub.endpoint),
          }
        : { installId: installId() },
    ),
    keepalive: true,
  }).catch(() => {});
}

// Reconciliation pass for page load: re-register the subscription if the
// browser still holds one but the server lost it (endpoint rotated, or the
// VAPID key rotated under it — flagged via needsResubscribe).
export async function reconcileSubscription(): Promise<void> {
  if (detectSupport() !== "supported") return;
  const registration = await registerServiceWorker();
  let sub = await registration?.pushManager.getSubscription();
  if (!sub) return;
  const params = new URLSearchParams({ endpoint: sub.endpoint, installId: installId() });
  const res = await fetch(`/api/push/status?${params}`).catch(() => null);
  if (res?.ok) {
    const status = (await res.json()) as { subscribed: boolean; needsResubscribe?: boolean };
    if (status.subscribed && !status.needsResubscribe && storedClaimToken(sub.endpoint)) return;
    if (status.needsResubscribe) {
      // The stored binding is dead — unsubscribe at the browser too, not just
      // the server, so subscribe() creates a fresh one under the current key.
      await sub.unsubscribe().catch(() => {});
      const result = await subscribe();
      if ("ok" in result) return;
      sub = (await registration?.pushManager.getSubscription()) ?? null;
      if (!sub) return;
    }
  }
  // Server has lost/deactivated the row — re-register it.
  const json = sub.toJSON();
  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      endpoint: sub.endpoint,
      keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
      installId: installId(),
      claimToken: storedClaimToken(sub.endpoint),
      device: await deviceHint(),
    }),
  }).catch(() => null);
  if (response?.ok) {
    const registered = (await response.json()) as { claimToken?: unknown };
    saveClaimToken(sub.endpoint, registered.claimToken);
  }
}
