// Native Web Push for Good Morning Indian.
//
// This service owns everything that touches the Web Push protocol:
//   - the VAPID keypair (the private key never leaves this process)
//   - browser push subscription records (endpoint + encryption keys)
//   - the actual sendNotification calls, triggered by the Next.js app's
//     durable notification engine through POST /api/internal/push/send
//
// The two services share one MongoDB. Subscriptions written here are
// claimed/associated with signed-in accounts by the frontend app, and
// delivery rows written by the frontend are fulfilled here.
//
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT — required to send.
//   PUSH_INTERNAL_SECRET — shared bearer token guarding the internal send API.
//   NEXT_PUBLIC_VAPID_PUBLIC_KEY — same public key, exposed to browsers.

import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { ObjectId } from "mongodb";
import webpush from "web-push";
import { collections } from "./db.js";

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@example.com";
const INTERNAL_SECRET = process.env.PUSH_INTERNAL_SECRET || "";

let vapidReady = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  vapidReady = true;
} else {
  console.warn("[push] VAPID keys not configured — push sending is disabled.");
}

export const pushConfigured = () => vapidReady;
export const publicKey = () => VAPID_PUBLIC_KEY;

// ── Endpoint validation (SSRF guard) ───────────────────────────────────────
// The push endpoint is a URL WE post to — a hostile value could aim web-push
// at internal infrastructure. Accept https only, no IP literals, no internal
// names, and resolve the host to reject private/loopback addresses.

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "169.254.169.254",
]);

function isPrivateIp(ip) {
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

async function assertSafeEndpoint(raw) {
  let url;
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
  } catch (error) {
    if (error.status) throw error;
    // DNS failure — the send would fail anyway; let it through and count on
    // the push service returning an error we log honestly.
  }
  return url.toString();
}

// ── Rate limiting ──────────────────────────────────────────────────────────
// Small fixed-window per-IP buckets. Public push endpoints get a low ceiling;
// this is per-process state, deliberately simple (no new infra).

const buckets = new Map();
function rateLimit(req, res, key, limit, windowMs) {
  const bucketKey = `${key}:${req.ip}`;
  const now = Date.now();
  let bucket = buckets.get(bucketKey);
  if (!bucket || bucket.reset <= now) {
    bucket = { count: 0, reset: now + windowMs };
    buckets.set(bucketKey, bucket);
    if (buckets.size > 20_000) {
      for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
    }
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    res.status(429).json({ error: "Too many requests — try again shortly." });
    return false;
  }
  return true;
}

// ── Subscription payloads ──────────────────────────────────────────────────

const str = (value, max = Infinity) => String(value ?? "").trim().slice(0, max);

function cleanDevice(input) {
  const src = input && typeof input === "object" ? input : {};
  return {
    browser: str(src.browser, 40),
    os: str(src.os, 40),
    formFactor: ["desktop", "mobile", "tablet"].includes(src.formFactor) ? src.formFactor : "",
  };
}

function subPublic(doc) {
  return {
    subscribed: doc?.status === "active",
    claimRequired: !doc?.claimTokenHash,
    needsResubscribe: Boolean(doc?.resubscribeRequired),
    userLinked: Boolean(doc?.userId),
    createdAt: doc?.createdAt ?? null,
    lastSeenAt: doc?.lastSeenAt ?? null,
  };
}

// ── Public endpoints ───────────────────────────────────────────────────────

export function registerPushRoutes(app) {
  app.get("/api/push/public-key", (req, res) => {
    if (!vapidReady) return res.status(503).json({ error: "Push is not configured." });
    res.json({ publicKey: VAPID_PUBLIC_KEY });
  });

  // The browser registers its subscription keys and receives a claim token;
  // later account and unsubscribe actions must prove both values.
  app.post("/api/push/subscribe", async (req, res) => {
    if (!vapidReady) return res.status(503).json({ error: "Push is not configured." });
    if (!rateLimit(req, res, "sub", 30, 60_000)) return;
    const body = req.body ?? {};
    const keys = body.keys ?? {};
    const p256dh = str(keys.p256dh, 200);
    const auth = str(keys.auth, 100);
    const installId = str(body.installId, 80);
    if (!p256dh || !auth || !installId || !/^[A-Za-z0-9_-]{16,80}$/.test(installId)) {
      return res.status(400).json({ error: "A valid subscription and install id are required." });
    }
    let endpoint;
    try {
      endpoint = await assertSafeEndpoint(body.endpoint);
    } catch (error) {
      return res.status(error.status || 400).json({ error: error.message });
    }
    const now = new Date();
    const existing = await collections.pushSubscriptions.findOne({ endpoint });
    if (existing && (existing.keys?.p256dh !== p256dh || existing.keys?.auth !== auth)) {
      return res.status(409).json({ error: "This push subscription is already registered." });
    }
    const providedClaimToken = str(body.claimToken, 100);
    const claimTokenMatches = Boolean(existing?.claimTokenHash && /^[A-Za-z0-9_-]{43}$/.test(providedClaimToken) &&
      existing.keys?.p256dh === p256dh &&
      existing.keys?.auth === auth &&
      (() => {
        const expected = Buffer.from(existing.claimTokenHash, "hex");
        const provided = crypto.createHash("sha256").update(providedClaimToken).digest();
        return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
      })());
    const claimToken = claimTokenMatches ? providedClaimToken : crypto.randomBytes(32).toString("base64url");
    if (existing?.claimTokenHash) {
      if (!existing.keys || existing.keys.p256dh !== p256dh || existing.keys.auth !== auth) {
        return res.status(403).json({ error: "This browser could not prove ownership of the push subscription." });
      }
    }
    // A re-subscribe from a *different* install id can't prove it's the same
    // person — drop the account link so account A's alerts can't reach
    // whoever now owns this subscription.
    const unlink = existing?.anonId && existing.anonId !== installId;
    const fields = {
      endpoint,
      keys: { p256dh, auth },
      claimTokenHash: crypto.createHash("sha256").update(claimToken).digest("hex"),
      anonId: installId,
      status: "active",
      lastSeenAt: now,
      device: cleanDevice(body.device),
      ua: str(req.headers["user-agent"], 300),
      ...(unlink ? { userId: null } : {}),
    };
    if (existing) {
      const updated = await collections.pushSubscriptions.updateOne(
        {
          _id: existing._id,
          ...(existing.claimTokenHash
            ? { claimTokenHash: existing.claimTokenHash }
            : { claimTokenHash: { $exists: false } }),
        },
        { $set: fields, $unset: { deactivatedAt: "" } },
      );
      if (updated.matchedCount !== 1) {
        return res.status(409).json({ error: "This push subscription changed; register it again." });
      }
    } else {
      try {
        await collections.pushSubscriptions.insertOne({
          ...fields,
          userId: null,
          createdAt: now,
        });
      } catch (error) {
        if (error.code === 11000) {
          return res.status(409).json({ error: "This push subscription was registered in another request." });
        }
        throw error;
      }
    }
    res.status(201).json({ ok: true, claimToken });
  });

  app.post("/api/push/unsubscribe", async (req, res) => {
    if (!rateLimit(req, res, "unsub", 30, 60_000)) return;
    const endpoint = str(req.body?.endpoint, 2000);
    const installId = str(req.body?.installId, 80);
    const keys = req.body?.keys ?? {};
    const claimToken = str(req.body?.claimToken, 100);
    if (!endpoint || !installId || !keys.p256dh || !keys.auth) {
      return res.status(400).json({ error: "Subscription credentials are required." });
    }
    const doc = await collections.pushSubscriptions.findOne({ endpoint });
    const matchingKeys = doc?.keys?.p256dh === keys.p256dh && doc?.keys?.auth === keys.auth;
    const expectedToken = doc?.claimTokenHash ? Buffer.from(doc.claimTokenHash, "hex") : null;
    const providedToken = claimToken
      ? crypto.createHash("sha256").update(claimToken).digest()
      : null;
    const matchingToken = !expectedToken || Boolean(
      providedToken &&
      expectedToken.length === providedToken.length &&
      crypto.timingSafeEqual(expectedToken, providedToken),
    );
    if (doc && doc.anonId === installId && matchingKeys && matchingToken) {
      await collections.pushSubscriptions.updateOne(
        { _id: doc._id },
        { $set: { status: "deactivated", deactivatedAt: new Date(), userId: null } },
      );
    }
    res.json({ ok: true });
  });

  app.get("/api/push/status", async (req, res) => {
    const endpoint = str(req.query.endpoint, 2000);
    const installId = str(req.query.installId, 80);
    if (!endpoint || !installId) {
      return res.status(400).json({ error: "Endpoint and install id are required." });
    }
    const doc = await collections.pushSubscriptions.findOne({ endpoint, anonId: installId });
    res.json(subPublic(doc));
  });

  // Best-effort telemetry from the service worker: a push reaching the device
  // ("received") and dismissals ("closed"). Never treated as views — a shown
  // notification is not proof a human saw it.
  app.post("/api/push/events", async (req, res) => {
    if (!rateLimit(req, res, "events", 120, 60_000)) return;
    const body = req.body ?? {};
    const event = str(body.event, 20);
    const notificationId = str(body.notificationId, 80);
    if (!["received", "closed", "clicked"].includes(event) || !notificationId) {
      return res.status(400).json({ error: "Unknown event." });
    }
    const endpoint = str(body.endpoint, 2000);
    const sub = endpoint
      ? await collections.pushSubscriptions.findOne({ endpoint }, { projection: { _id: 1 } })
      : null;
    const campaignId = str(body.campaignId, 80) || null;
    const notifOid = ObjectId.isValid(notificationId) ? new ObjectId(notificationId) : null;
    const campOid = campaignId && ObjectId.isValid(campaignId) ? new ObjectId(campaignId) : null;
    await collections.pushEvents.insertOne({
      notificationId,
      event,
      subscriptionId: sub?._id ?? null,
      campaignId,
      at: new Date(),
    });
    if (sub && event === "received" && notifOid) {
      await collections.notificationDeliveryLogs.updateMany(
        { notificationId: notifOid, subscriptionId: sub._id, status: "ACCEPTED" },
        { $set: { status: "DEVICE_RECEIVED", receivedAt: new Date(), updatedAt: new Date() } },
      );
    }
    if (event === "clicked" && notifOid) {
      const clicks = await collections.notificationDeliveryLogs.updateMany(
        { notificationId: notifOid, subscriptionId: sub?._id ?? null },
        { $set: { clickedAt: new Date(), updatedAt: new Date() } },
      );
      if (campOid && clicks.modifiedCount) {
        await collections.notificationCampaigns.updateOne(
          { _id: campOid },
          { $inc: { "stats.clicked": 1 } },
        );
      }
    }
    res.status(202).json({ ok: true });
  });

  // ── Internal send API ──────────────────────────────────────────────────
  // Called by the Next.js delivery engine — never by browsers. Each delivery
  // references a stored subscription by id so endpoint+keys never travel
  // over HTTP; results are returned per delivery for the engine to record.

  app.post("/api/internal/push/send", async (req, res) => {
    if (!INTERNAL_SECRET) return res.status(503).json({ error: "Internal send is not configured." });
    const authHeader = req.headers.authorization ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const ok =
      token.length === INTERNAL_SECRET.length &&
      crypto.timingSafeEqual(Buffer.from(token), Buffer.from(INTERNAL_SECRET));
    if (!ok) return res.status(401).json({ error: "Unauthorized" });
    if (!vapidReady) return res.status(503).json({ error: "Push is not configured." });

    const deliveries = Array.isArray(req.body?.deliveries) ? req.body.deliveries : [];
    if (!deliveries.length || deliveries.length > 500) {
      return res.status(400).json({ error: "1–500 deliveries per request." });
    }

    const ids = deliveries
      .map((d) => str(d?.subscriptionId, 40))
      .filter(Boolean);
    const { ObjectId } = await import("mongodb");
    const subs = new Map(
      (
        await collections.pushSubscriptions
          .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } })
          .toArray()
      ).map((doc) => [String(doc._id), doc]),
    );

    const results = [];
    for (const delivery of deliveries) {
      const logId = str(delivery.logId, 60);
      const sub = subs.get(str(delivery.subscriptionId, 40));
      const payload = delivery.payload && typeof delivery.payload === "object" ? delivery.payload : {};
      const encoded = JSON.stringify(payload);
      if (!sub || sub.status !== "active") {
        results.push({ logId, outcome: "inactive" });
        continue;
      }
      if (encoded.length > 3800) {
        results.push({ logId, outcome: "invalid", status: 413, error: "Payload too large." });
        continue;
      }
      const ttl = Math.min(Math.max(Number(delivery.ttl) || 3600, 0), 86_400);
      const urgency = ["very-low", "low", "normal", "high"].includes(delivery.urgency)
        ? delivery.urgency
        : "normal";
      try {
        const response = await webpush.sendNotification(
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
      } catch (error) {
        const status = error.statusCode ?? 0;
        if (status === 404 || status === 410) {
          await collections.pushSubscriptions.updateOne(
            { _id: sub._id },
            { $set: { status: "expired", deactivatedAt: new Date() } },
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
            error: str(error.body || error.message, 200),
          });
        } else if (status >= 500) {
          results.push({ logId, outcome: "failed", status, error: "Push service error." });
        } else {
          // No status code. Permanent local errors (bad keys, VAPID config,
          // payload problems) must not be retried — classify them as invalid.
          // Genuine network failures stay "ambiguous" (the push may have gone
          // out), and only admins retry those.
          const message = str(error.message, 200);
          const permanent =
            /not valid|too small|too big|too large|encrypt|vapid|authentication token|malformed|invalid key/i.test(
              message,
            );
          results.push({
            logId,
            outcome: permanent ? "invalid" : "ambiguous",
            error: message,
          });
        }
      }
    }
    res.json({ results });
  });
}
