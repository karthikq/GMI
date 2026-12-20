import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { sendPlanConfirmEmail } from "@/lib/email";
import { PLANS, type PlanId } from "@/lib/plans";
import { configuredPaymentProvider } from "@/lib/paymentProvider";
import { normalizeIndianMobilePhone } from "@/lib/phoneNumbers";
import { isEditorial } from "@/lib/roles";
import { safeInternalPath } from "@/lib/paymentStatus";

export type ReconcileStatus = "success" | "pending" | "failed" | "cancelled";

const API_VERSION = "2025-01-01";

class CashfreeApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "CashfreeApiError";
  }
}

export function cashfreeMode(): "production" | "sandbox" {
  return process.env.CASHFREE_ENV === "production" ? "production" : "sandbox";
}

const baseUrl = () =>
  cashfreeMode() === "production"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";

function credentials() {
  const clientId = process.env.CASHFREE_API_KEY;
  const secret = process.env.CASHFREE_API_SECRET;
  if (!clientId || !secret) {
    throw new Error("Cashfree payments are not configured.");
  }
  return { clientId, secret };
}

async function cfFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit,
): Promise<T> {
  const { clientId, secret } = credentials();
  const response = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-client-id": clientId,
      "x-client-secret": secret,
      "x-api-version": API_VERSION,
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });
  let data: T;
  try {
    data = (await response.json()) as T;
  } catch {
    throw new Error("Cashfree returned an invalid response.");
  }
  if (!response.ok) {
    throw new CashfreeApiError(`Cashfree request failed (${response.status}).`, response.status);
  }
  return data;
}

async function ensurePlan(plan: PlanId, name: string, amount: number): Promise<string> {
  const planId = `gmi-${plan}`;
  await connect();
  const cacheKey = `cashfreePlan:${planId}`;
  const cached = await collections.settings.findOne({ _id: cacheKey });
  if (cached?.value) return planId;
  try {
    await cfFetch(`/plans/${planId}`, { method: "GET" });
  } catch (error) {
    if (!(error instanceof CashfreeApiError) || error.statusCode !== 404) throw error;
    await cfFetch("/plans", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId,
        plan_name: `GMI ${name}`,
        plan_type: "PERIODIC",
        plan_currency: "INR",
        plan_recurring_amount: amount,
        plan_max_amount: amount,
        plan_intervals: 1,
        plan_interval_type: "MONTH",
        plan_max_cycles: 1200,
      }),
    });
  }
  await collections.settings.updateOne(
    { _id: cacheKey },
    { $set: { value: planId } },
    { upsert: true },
  );
  return planId;
}

export async function createCashfreeSubscription(args: {
  userId: string;
  planId: PlanId;
  returnPath?: string;
  customer: { name: string; email: string };
}): Promise<{ sessionId: string; subscriptionId: string }> {
  if (configuredPaymentProvider() !== "cashfree") {
    throw new Error("Cashfree is not the selected payment provider.");
  }
  if (!ObjectId.isValid(args.userId)) throw new Error("Sign in to subscribe.");
  const plan = PLANS.find((item) => item.id === args.planId && item.amount > 0);
  if (!plan) throw new Error("That plan can't be purchased online.");
  const userId = new ObjectId(args.userId);
  await connect();
  const user = await collections.users.findOne({ _id: userId });
  if (!user) throw new Error("Your account could not be found.");
  const phone = String(user.phone ?? "").trim();
  if (!phone) throw new Error("Enter a phone number to set up Cashfree Autopay.");
  const normalizedPhone = normalizeIndianMobilePhone(phone);
  if (!normalizedPhone) throw new Error("Your account needs a valid Indian mobile number.");
  if (
    process.env.CASHFREE_REQUIRE_VERIFIED_PHONE === "true"
    && !(user.phoneVerifiedAt instanceof Date)
  ) {
    throw new Error("Verify your mobile number before setting up Cashfree Autopay.");
  }
  if (!/^\S+@\S+\.\S+$/.test(user.email)) {
    throw new Error("Your account does not have a valid email address.");
  }

  const previous = user.subscription as
    | {
        id?: string;
        provider?: string;
        status?: string;
        updatedAt?: Date | string;
        initiationAttempts?: number;
        initiationWindowStart?: Date | string;
        currentPeriodEnd?: Date | string;
        expiresAt?: Date | string;
      }
    | undefined;
  const terminalStatuses = ["CANCELLED", "COMPLETED", "EXPIRED", "FAILED"];
  if (
    previous?.id &&
    !terminalStatuses.includes(String(previous.status ?? "").toUpperCase())
  ) {
    throw new Error("An active Cashfree mandate already exists on your account.");
  }
  const now = new Date();
  const attemptWindowStart = previous?.initiationWindowStart
    ? new Date(previous.initiationWindowStart)
    : null;
  const recentAttempts =
    attemptWindowStart &&
    Number.isFinite(attemptWindowStart.getTime()) &&
    now.getTime() - attemptWindowStart.getTime() < 60 * 60 * 1000
      ? previous?.initiationAttempts ?? 0
      : 0;
  if (recentAttempts >= 5) {
    throw new Error("Too many Cashfree setup attempts. Please wait before trying again.");
  }

  const planId = await ensurePlan(plan.id, plan.name, plan.amount);
  const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const subscriptionId = `gmi_${Date.now().toString(36)}_${crypto.randomBytes(10).toString("hex")}`;
  const lockFilter: Record<string, unknown> = { _id: userId };
  for (const [field, value] of [
    ["subscription.id", previous?.id],
    ["subscription.provider", previous?.provider],
    ["subscription.status", previous?.status],
    ["subscription.updatedAt", previous?.updatedAt],
  ] as const) {
    lockFilter[field] = value == null ? { $in: [null] } : value;
  }
  const locked = await collections.users.updateOne(
    lockFilter,
    {
      $set: {
        phone: normalizedPhone,
        "subscription.id": subscriptionId,
        "subscription.provider": "cashfree",
        "subscription.planId": plan.id,
        "subscription.status": "INITIATING",
        "subscription.updatedAt": now,
        "subscription.initiationWindowStart": recentAttempts ? attemptWindowStart : now,
      },
      $inc: { "subscription.initiationAttempts": 1 },
      $unset: { "subscription.cfId": "" },
    },
  );
  if (locked.modifiedCount !== 1) {
    throw new Error("A payment setup is already in progress. Refresh the page and check its status.");
  }

  let subscription: {
    cf_subscription_id?: string | number;
    subscription_session_id?: string;
  };
  try {
    subscription = await cfFetch("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        subscription_id: subscriptionId,
        customer_details: {
          customer_name: user.name ?? "Reader",
          customer_email: user.email,
          customer_phone: normalizedPhone,
        },
        plan_details: { plan_id: planId },
        authorization_details: {
          authorization_amount: 1,
          authorization_amount_refund: true,
          payment_methods: ["upi", "card", "enach"],
        },
        subscription_meta: {
          return_url: (() => {
            const returnUrl = new URL("/payment/status", siteUrl);
            returnUrl.searchParams.set("subscription_id", subscriptionId);
            returnUrl.searchParams.set("next", safeInternalPath(args.returnPath));
            return returnUrl.toString();
          })(),
          notification_channel: ["EMAIL"],
        },
        subscription_expiry_time: "2100-01-01T00:00:00Z",
        subscription_tags: { site_plan: plan.id },
      }),
    });
  } catch (error) {
    if (error instanceof CashfreeApiError && error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 409) {
      await collections.users.updateOne(
        { _id: userId, "subscription.id": subscriptionId },
        { $set: { "subscription.status": "FAILED", "subscription.updatedAt": new Date() } },
      );
    }
    throw error;
  }
  if (!subscription.subscription_session_id) {
    throw new Error("Cashfree did not return a checkout session.");
  }
  await collections.users.updateOne(
    { _id: userId, "subscription.id": subscriptionId },
    {
      $set: {
        ...(subscription.cf_subscription_id
          ? { "subscription.cfId": String(subscription.cf_subscription_id) }
          : {}),
        "subscription.status": "created",
        "subscription.updatedAt": new Date(),
      },
    },
  );
  return { sessionId: subscription.subscription_session_id, subscriptionId };
}

export async function reconcileSubscription(subscriptionId: string): Promise<ReconcileStatus> {
  await connect();
  const user = await collections.users.findOne({
    $or: [{ "subscription.id": subscriptionId }, { "subscription.cfId": subscriptionId }],
  });
  if (!user) return "failed";
  let status: string;
  try {
    const subscription = await cfFetch<{ subscription_status?: string }>(
      `/subscriptions/${user.subscription?.id ?? subscriptionId}`,
      { method: "GET" },
    );
    status = String(subscription.subscription_status ?? "").toUpperCase();
  } catch {
    return "pending";
  }
  const planId = user.subscription?.planId;
  const now = new Date();
  const knownStatuses = new Set([
    "ACTIVE",
    "INITIALIZED",
    "PENDING",
    "BANK_APPROVAL_PENDING",
    "CANCELLED",
    "COMPLETED",
    "EXPIRED",
    "FAILED",
  ]);
  if (!knownStatuses.has(status)) status = "PENDING";
  if (status === "ACTIVE") {
    const update: Record<string, unknown> = {
      "subscription.status": status,
      "subscription.provider": "cashfree",
      "subscription.updatedAt": now,
    };
    if (planId) {
      update.plan = planId;
      update.planSince = now;
    }
    if (!isEditorial(user.role)) update.role = "subscriber";
    await collections.users.updateOne({ _id: user._id }, { $set: update });
    const plan = PLANS.find((item) => item.id === planId);
    if (plan && user.plan !== planId) {
      try {
        const noticeKey = `cashfree-subscription-active:${user._id}:${user.subscription?.id ?? subscriptionId}`;
        let isFirstActivation = false;
        try {
          const created = await collections.notifications.updateOne(
            { "meta.subscriptionActivationKey": noticeKey },
            {
              $setOnInsert: {
                type: "SUBSCRIPTION",
                priority: "NORMAL",
                title: "Membership activated",
                body: `Your ${plan.name} membership is active.`,
                url: "/subscribe",
                recipientId: user._id,
                meta: { subscriptionActivationKey: noticeKey },
                createdAt: now,
              },
            },
            { upsert: true },
          );
          isFirstActivation = created.upsertedCount === 1;
        } catch (error) {
          if (
            !error ||
            typeof error !== "object" ||
            !("code" in error) ||
            error.code !== 11000
          ) {
            throw error;
          }
        }
        const notice = await collections.notifications.findOne({
          "meta.subscriptionActivationKey": noticeKey,
        });
        if (!notice) throw new Error("Subscription activation notification was not stored.");
        await collections.userNotifications.updateOne(
          { userId: user._id, notificationId: notice._id },
          { $setOnInsert: { userId: user._id, notificationId: notice._id, createdAt: now } },
          { upsert: true },
        );
        if (isFirstActivation && user.email) {
          const emailStatus = await sendPlanConfirmEmail(user.email, user.name ?? user.email, plan);
          if (emailStatus !== "sent") {
            console.error("[cashfree] Subscription activation email was not sent.", { emailStatus });
          }
        }
      } catch (error) {
        console.error("[cashfree] Subscription activation notification failed.", error);
      }
    }
    return "success";
  }
  if (status === "CANCELLED" || status === "COMPLETED" || status === "EXPIRED") {
    const update: Record<string, unknown> = {
      "subscription.status": status,
      "subscription.updatedAt": now,
    };
    if (user.plan === planId) {
      update.plan = "free";
      if (!isEditorial(user.role)) update.role = "reader";
    }
    await collections.users.updateOne({ _id: user._id }, { $set: update });
    return "cancelled";
  }
  await collections.users.updateOne(
    { _id: user._id },
    { $set: { "subscription.status": status || "PENDING", "subscription.updatedAt": now } },
  );
  return status === "INITIALIZED" || status === "BANK_APPROVAL_PENDING" ? "pending" : "failed";
}

export async function awaitReconcile(
  subscriptionId: string,
  tries = 4,
  delayMs = 1500,
): Promise<ReconcileStatus> {
  let status: ReconcileStatus = "pending";
  for (let attempt = 0; attempt < tries && status === "pending"; attempt += 1) {
    status = await reconcileSubscription(subscriptionId).catch(() => "pending");
    if (status === "pending" && attempt + 1 < tries) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return status;
}

export async function confirmSubscription(
  userId: string,
  subscriptionId: string,
  tries = 4,
): Promise<ReconcileStatus> {
  if (!ObjectId.isValid(userId)) return "failed";
  await connect();
  const user = await collections.users.findOne({ _id: new ObjectId(userId) });
  if (!user) return "failed";
  const subscription = user.subscription;
  if (subscription?.id !== subscriptionId && subscription?.cfId !== subscriptionId) {
    return "failed";
  }
  return awaitReconcile(subscription.id ?? subscriptionId, tries);
}

export function verifyWebhookSignature(
  rawBody: string,
  timestamp: string | null,
  signature: string | null,
): boolean {
  const secret = process.env.CASHFREE_WEBHOOK_SECRET ?? process.env.CASHFREE_API_SECRET;
  if (!secret || !timestamp || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(timestamp + rawBody)
    .digest("base64");
  const expectedBytes = Buffer.from(expected);
  const signatureBytes = Buffer.from(signature);
  return (
    expectedBytes.length === signatureBytes.length &&
    crypto.timingSafeEqual(expectedBytes, signatureBytes)
  );
}
