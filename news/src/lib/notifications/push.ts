// Web Push delivery engine. Supports direct sending via web-push
// when VAPID keys are configured in env, with automatic fallback to
// POST /api/internal/push/send on the external push service.
import dns from "node:dns/promises";
import net from "node:net";
import { ObjectId } from "mongodb";
import { sendNotification, setVapidDetails } from "web-push";
import { collections, connect } from "../db";
import type { PushPayload } from "./types";

const VAPID_PUBLIC_KEY =
  process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT =
  process.env.VAPID_SUBJECT || "mailto:desk@goodmorningindian.example";

let vapidReady = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    vapidReady = true;
  } catch (error) {
    console.error("[push] Failed to configure VAPID:", error);
  }
}

export const pushConfigured = () => vapidReady || Boolean(process.env.PUSH_INTERNAL_SECRET);

function pushApiBase(): string {
  const configured = process.env.PUSH_API_INTERNAL_URL ?? process.env.NEWS_API_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:4000";
}

export type SendResult = {
  logId: string;
  outcome: "accepted" | "gone" | "rate-limited" | "invalid" | "failed" | "ambiguous" | "inactive";
  status?: number;
  retryAfter?: number;
  error?: string;
};

export type PushSendItem = {
  logId: string;
  subscriptionId: string;
  payload: PushPayload;
  ttl?: number;
  urgency?: "very-low" | "low" | "normal" | "high";
};

// ── Direct send via web-push ──────────────────────────────────────────────

async function sendDirectBatch(items: PushSendItem[]): Promise<SendResult[]> {
  await connect();
  const validIds = items
    .map((d) => d.subscriptionId)
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const subs = new Map(
    (
      await collections.pushSubscriptions
        .find({ _id: { $in: validIds } })
        .toArray()
    ).map((doc) => [String(doc._id), doc]),
  );

  const results: SendResult[] = [];
  for (const delivery of items) {
    const logId = String(delivery.logId);
    const sub = subs.get(String(delivery.subscriptionId));
    if (!sub || sub.status !== "active") {
      results.push({ logId, outcome: "inactive" });
      continue;
    }

    const payload = delivery.payload;
    const encoded = JSON.stringify(payload ?? {});
    if (encoded.length > 3800) {
      results.push({ logId, outcome: "invalid", status: 413, error: "Payload too large." });
      continue;
    }

    const ttl = Math.min(Math.max(Number(delivery.ttl) || 3600, 0), 86_400);
    const urgency = ["very-low", "low", "normal", "high"].includes(String(delivery.urgency))
      ? (delivery.urgency as "very-low" | "low" | "normal" | "high")
      : "normal";

    try {
      const response = await sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        },
        encoded,
        {
          TTL: ttl,
          urgency,
          ...(payload.tag ? { topic: String(payload.tag).slice(0, 32) } : {}),
        },
      );
      await collections.pushSubscriptions.updateOne(
        { _id: sub._id },
        { $set: { lastSuccessAt: new Date(), lastSeenAt: new Date() } },
      );
      results.push({ logId, outcome: "accepted", status: response.statusCode ?? 201 });
    } catch (err: unknown) {
      const error = err as { statusCode?: number; headers?: Record<string, string>; body?: string; message?: string };
      const status = error.statusCode ?? 0;
      if (
        status === 404 ||
        status === 410 ||
        // VAPID key rotated after the subscription was created — the push
        // service binds each endpoint to the key that made it, so this 403
        // is permanent. Flag it so the client re-subscribes on next load.
        (status === 403 && /vapid|credentials/i.test(String(error.body ?? error.message ?? "")))
      ) {
        await collections.pushSubscriptions.updateOne(
          { _id: sub._id },
          {
            $set: {
              status: "expired",
              resubscribeRequired: true,
              deactivatedAt: new Date(),
            },
          },
        );
        results.push({ logId, outcome: "gone", status });
      } else if (status === 429) {
        const retryAfter = Number(error.headers?.["retry-after"]) || 60;
        results.push({ logId, outcome: "rate-limited", status, retryAfter });
      } else if (status >= 400 && status < 500) {
        results.push({
          logId,
          outcome: "invalid",
          status,
          error: String(error.body || error.message || "").slice(0, 200),
        });
      } else if (status >= 500) {
        results.push({ logId, outcome: "failed", status, error: "Push service error." });
      } else {
        // No status code. Permanent local errors (bad keys, VAPID config,
        // payload problems) must not be retried — classify them as invalid.
        // Genuine network failures stay "ambiguous" (the push may have gone
        // out), and only admins retry those.
        const message = String(error.message ?? "").slice(0, 200);
        const permanent =
          /not valid|too small|too big|too large|encrypt|vapid|authentication token|malformed|invalid key/i.test(
            message,
          );
        results.push({ logId, outcome: permanent ? "invalid" : "ambiguous", error: message });
      }
    }
  }
  return results;
}

// ── HTTP send via push service ────────────────────────────────────────────

async function sendHttpBatch(items: PushSendItem[]): Promise<SendResult[] | null> {
  const secret = process.env.PUSH_INTERNAL_SECRET;
  if (!secret || !items.length) return items.length ? null : [];
  try {
    const response = await fetch(`${pushApiBase()}/api/internal/push/send`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ deliveries: items }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { results?: SendResult[] };
    return Array.isArray(body.results) ? body.results : null;
  } catch {
    return null;
  }
}

export async function sendPushBatch(items: PushSendItem[]): Promise<SendResult[] | null> {
  if (!items.length) return [];
  if (vapidReady) {
    return sendDirectBatch(items);
  }
  return sendHttpBatch(items);
}

// Public VAPID key for the browser — env first, falling back to HTTP.
export async function getPublicKey(): Promise<string | null> {
  if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (VAPID_PUBLIC_KEY) return VAPID_PUBLIC_KEY;
  try {
    const response = await fetch(`${pushApiBase()}/api/push/public-key`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { publicKey?: string };
    return body.publicKey ?? null;
  } catch {
    return null;
  }
}

export function browserPushApiBase(): string {
  return (process.env.NEXT_PUBLIC_NEWS_API_URL ?? "").replace(/\/$/, "");
}

// ── Endpoint & Device validation ──────────────────────────────────────────

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "169.254.169.254",
]);

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a === 0 ||
      a >= 224
    );
  }
  const low = ip.toLowerCase();
  return low === "::1" || low.startsWith("fe80") || low.startsWith("fc") || low.startsWith("fd");
}

export async function assertSafeEndpoint(raw: unknown): Promise<string> {
  let url: URL;
  try {
    url = new URL(String(raw));
  } catch {
    throw Object.assign(new Error("Invalid endpoint URL."), { status: 400 });
  }
  if (url.protocol !== "https:") {
    throw Object.assign(new Error("Push endpoints must be https."), { status: 400 });
  }
  const host = url.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".internal") || host.endsWith(".local")) {
    throw Object.assign(new Error("Endpoint host is not allowed."), { status: 400 });
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw Object.assign(new Error("Endpoint host is not allowed."), { status: 400 });
    }
    return url.toString();
  }
  try {
    const { address } = await dns.lookup(host);
    if (isPrivateIp(address)) {
      throw Object.assign(new Error("Endpoint host is not allowed."), { status: 400 });
    }
  } catch (error: unknown) {
    if ((error as { status?: number })?.status) throw error;
  }
  return url.toString();
}

export function cleanDevice(input: unknown): { browser: string; os: string; formFactor: string } {
  const src = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const str = (v: unknown, max = 40) => String(v ?? "").trim().slice(0, max);
  const formFactor = ["desktop", "mobile", "tablet"].includes(String(src.formFactor)) ? String(src.formFactor) : "";
  return {
    browser: str(src.browser, 40),
    os: str(src.os, 40),
    formFactor,
  };
}
