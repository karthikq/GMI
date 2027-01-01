import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { sendPlanConfirmEmail } from "@/lib/email";
import { PLANS, type PlanId } from "@/lib/plans";
import { configuredPaymentProvider } from "@/lib/paymentProvider";
import { isEditorial } from "@/lib/roles";
import { safeInternalPath } from "@/lib/paymentStatus";

export type ReconcileStatus = "success" | "pending" | "failed" | "cancelled";

const API_VERSION = "2025-01-01";
export type CashfreePlanHealthStatus =
  | "not_configured"
  | "healthy"
  | "profile_inactive"
  | "plan_missing"
  | "unavailable";

class CashfreeApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly providerCode?: string,
  ) {
    super(message);
    this.name = "CashfreeApiError";
  }
}

function isCashfreeNotFound(error: unknown, providerCode: string): boolean {
  return (
    error instanceof CashfreeApiError &&
    (error.statusCode === 404 ||
      (error.statusCode === 400 && error.providerCode === providerCode))
  );
}

export function cashfreeMode(): "production" | "sandbox" {
  return process.env.CASHFREE_ENV === "production" ? "production" : "sandbox";
}

const baseUrl = () =>
  cashfreeMode() === "production"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";

function cashfreeSiteUrl(): string {
  let url: URL;
  try {
    url = new URL(process.env.SITE_URL ?? "https://goodmorningindian.com");
  } catch {
    throw new Error("Set SITE_URL to a valid public HTTPS origin before using Cashfree.");
  }
  if (url.protocol !== "https:") {
    throw new Error("Set SITE_URL to a public HTTPS origin before using Cashfree.");
  }
  return url.origin;
}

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
    const errorBody =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    const providerMessage = [
      errorBody.message,
      errorBody.error_description,
      errorBody.error,
    ].find((value): value is string => typeof value === "string" && value.length > 0);
    const providerCode = [errorBody.code, errorBody.type].find(
      (value): value is string =>
        typeof value === "string" && value.length > 0,
    );
    const requestPath = path.replace(/\/subscriptions\/[^/]+(?=\/|$)/, "/subscriptions/:id");
    const detail = providerMessage
      ? `: ${providerMessage.slice(0, 240)}${providerCode ? ` (${providerCode})` : ""}`
      : providerCode
        ? ` (${providerCode})`
        : ".";
    throw new CashfreeApiError(
      `Cashfree ${init.method ?? "GET"} ${requestPath} failed (${response.status})${detail}`,
      response.status,
      providerCode,
    );
  }
  return data;
}

async function ensurePlan(plan: PlanId, name: string, amount: number): Promise<string> {
  const planId = `gmi-${plan}`;
  try {
    await cfFetch(`/plans/${encodeURIComponent(planId)}`, { method: "GET" });
    return planId;
  } catch (error) {
    if (!isCashfreeNotFound(error, "plan_not_found")) throw error;
  }

  try {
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
  } catch (error) {
    if (!(error instanceof CashfreeApiError) || error.statusCode !== 409) throw error;
    await cfFetch(`/plans/${encodeURIComponent(planId)}`, { method: "GET" });
  }
  return planId;
}

export async function cashfreePlanHealth(): Promise<{
  configured: boolean;
  mode: "production" | "sandbox";
  status: CashfreePlanHealthStatus;
}> {
  const configured = Boolean(process.env.CASHFREE_API_KEY && process.env.CASHFREE_API_SECRET);
  if (!configured) return { configured: false, mode: cashfreeMode(), status: "not_configured" };
  try {
    await cfFetch(`/plans/${encodeURIComponent("gmi-premium")}`, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    return { configured: true, mode: cashfreeMode(), status: "healthy" };
  } catch (error) {
    if (error instanceof CashfreeApiError) {
      const code = error.providerCode?.toLowerCase();
      if (code === "profile_inactive") {
        return { configured: true, mode: cashfreeMode(), status: "profile_inactive" };
      }
      if (error.statusCode === 404 || code === "plan_not_found") {
        return { configured: true, mode: cashfreeMode(), status: "plan_missing" };
      }
    }
    return { configured: true, mode: cashfreeMode(), status: "unavailable" };
  }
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
  if (!/^\S+@\S+\.\S+$/.test(user.email)) {
    throw new Error("Your account does not have a valid email address.");
  }

  const previous = user.subscription as
    | {
        id?: string;
        provider?: string;
        status?: string;
        planId?: string;
        cfId?: string;
        updatedAt?: Date | string;
        initiationAttempts?: number;
        initiationWindowStart?: Date | string;
        checkoutAbandonedAt?: Date | string;
        currentPeriodEnd?: Date | string;
        expiresAt?: Date | string;
      }
    | undefined;
  const pendingUpgrade = user.pendingSubscription as
    | {
        id?: string;
        status?: string;
        planId?: string;
        updatedAt?: Date | string;
        initiationAttempts?: number;
        initiationWindowStart?: Date | string;
      }
    | undefined;
  const terminalStatuses = [
    "CANCELLED",
    "CUSTOMER_CANCELLED",
    "COMPLETED",
    "EXPIRED",
    "LINK_EXPIRED",
    "CARD_EXPIRED",
    "FAILED",
  ];
  const isPremiumUpgrade =
    args.planId === "premium-plus" &&
    user.plan === "premium" &&
    previous?.provider === "cashfree" &&
    previous.planId === "premium" &&
    previous.status?.toUpperCase() === "ACTIVE";
  if (
    pendingUpgrade?.id &&
    !terminalStatuses.includes(String(pendingUpgrade.status ?? "").toUpperCase())
  ) {
    throw new Error("A Premium Plus upgrade is already in progress. Check its status before trying again.");
  }
  if (
    previous?.id &&
    previous.provider === "cashfree" &&
    previous.status?.toUpperCase() === "ACTIVE" &&
    !isPremiumUpgrade
  ) {
    throw new Error("An active Cashfree mandate already exists on your account.");
  }
  const now = new Date();
  const previousStatus = String(previous?.status ?? "").toUpperCase();
  const abandonedInitializedCheckout =
    previousStatus === "INITIALIZED" && Boolean(previous?.checkoutAbandonedAt);
  if (abandonedInitializedCheckout && previous?.id) {
    let existingStatus: string | null;
    try {
      const existing = await cfFetch<{ subscription_status?: string }>(
        `/subscriptions/${encodeURIComponent(previous.id)}`,
        { method: "GET" },
      );
      existingStatus = String(existing.subscription_status ?? "")
        .toUpperCase()
        .replace(/[\s-]+/g, "_");
    } catch (error) {
      if (!isCashfreeNotFound(error, "subscription_not_found")) throw error;
      existingStatus = null;
    }
    if (existingStatus === "ACTIVE") {
      throw new Error("An active Cashfree mandate already exists on your account.");
    }
    if (
      existingStatus !== null &&
      existingStatus !== "INITIALIZED" &&
      !terminalStatuses.includes(existingStatus)
    ) {
      throw new Error("Cashfree still reports a payment setup in progress. Refresh the status before retrying.");
    }
  }
  if (previous?.id && !terminalStatuses.includes(previousStatus) && !abandonedInitializedCheckout) {
    if (previousStatus === "INITIATING") {
      const previousUpdateTime = previous.updatedAt
        ? new Date(previous.updatedAt).getTime()
        : Number.NaN;
      const isStale =
        !Number.isFinite(previousUpdateTime) ||
        now.getTime() - previousUpdateTime >= 5 * 60 * 1000;
      if (!isStale) {
        throw new Error("A Cashfree payment setup is already in progress. Refresh the page and check its status.");
      }

      let existingStatus: string | null;
      try {
        const existing = await cfFetch<{ subscription_status?: string }>(
          `/subscriptions/${encodeURIComponent(previous.id)}`,
          { method: "GET" },
        );
        existingStatus = String(existing.subscription_status ?? "")
          .toUpperCase()
          .replace(/[\s-]+/g, "_");
      } catch (error) {
        if (!isCashfreeNotFound(error, "subscription_not_found")) throw error;
        existingStatus = null;
      }
      if (existingStatus === "ACTIVE") {
        throw new Error("An active Cashfree mandate already exists on your account.");
      }
      if (
        existingStatus !== null &&
        !terminalStatuses.includes(existingStatus)
      ) {
        throw new Error("A Cashfree payment setup is already in progress. Complete it or contact support before retrying.");
      }
    } else if (!isPremiumUpgrade) {
      throw new Error(
        previousStatus === "ACTIVE"
          ? "An active Cashfree mandate already exists on your account."
          : "A Cashfree payment setup is already in progress. Complete it or contact support before retrying.",
      );
    }
  }
  const attemptRecord = isPremiumUpgrade ? pendingUpgrade : previous;
  const attemptWindowStart = attemptRecord?.initiationWindowStart
    ? new Date(attemptRecord.initiationWindowStart)
    : null;
  const recentAttempts =
    attemptWindowStart &&
    Number.isFinite(attemptWindowStart.getTime()) &&
    now.getTime() - attemptWindowStart.getTime() < 60 * 60 * 1000
      ? attemptRecord?.initiationAttempts ?? 0
      : 0;
  if (recentAttempts >= 5) {
    throw new Error("Too many Cashfree setup attempts. Please wait before trying again.");
  }

  const planId = await ensurePlan(plan.id, plan.name, plan.amount);
  const siteUrl = cashfreeSiteUrl();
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
  if (isPremiumUpgrade) {
    lockFilter["pendingSubscription.id"] = pendingUpgrade?.id
      ? pendingUpgrade.id
      : { $in: [null] };
    if (pendingUpgrade?.id) {
      lockFilter["pendingSubscription.status"] = pendingUpgrade.status;
    }
  }
  const locked = await collections.users.updateOne(
    lockFilter,
    {
      $set: {
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.id`]: subscriptionId,
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.provider`]: "cashfree",
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.planId`]: plan.id,
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.status`]: "INITIATING",
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.updatedAt`]: now,
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.initiationWindowStart`]:
          recentAttempts ? attemptWindowStart : now,
      },
      $inc: {
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.initiationAttempts`]: 1,
      },
      $unset: {
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.cfId`]: "",
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.checkoutAbandonedAt`]: "",
        ...(isPremiumUpgrade
          ? {
              "pendingSubscription.nextScheduleDate": "",
              "pendingSubscription.currentPeriodEnd": "",
              "pendingSubscription.expiresAt": "",
            }
          : {}),
      },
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
          customer_phone: "9999999999",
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
        { _id: userId, [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.id`]: subscriptionId },
        {
          $set: {
            [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.status`]: "FAILED",
            [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.updatedAt`]: new Date(),
          },
        },
      );
    }
    throw error;
  }
  if (!subscription.subscription_session_id) {
    throw new Error("Cashfree did not return a checkout session.");
  }
  await collections.users.updateOne(
    { _id: userId, [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.id`]: subscriptionId },
    {
      $set: {
        ...(subscription.cf_subscription_id
          ? { [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.cfId`]: String(subscription.cf_subscription_id) }
          : {}),
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.status`]: "created",
        [`${isPremiumUpgrade ? "pendingSubscription" : "subscription"}.updatedAt`]: new Date(),
      },
    },
  );
  return { sessionId: subscription.subscription_session_id, subscriptionId };
}

export async function createCashfreeOrder(args: {
  userId: string;
  orderId: string;
  invoiceNumber: string;
  planId: PlanId;
  amount: number;
  retryOf: string;
}): Promise<{ paymentSessionId: string; mode: "production" | "sandbox" }> {
  if (configuredPaymentProvider() !== "cashfree") {
    throw new Error("Cashfree is not the selected payment provider.");
  }
  if (!ObjectId.isValid(args.userId)) throw new Error("Sign in to retry this payment.");
  if (
    !/^[A-Za-z0-9_-]{3,45}$/.test(args.orderId) ||
    !Number.isFinite(args.amount) ||
    args.amount <= 0 ||
    args.amount > 100_000
  ) {
    throw new Error("This payment cannot be retried.");
  }
  const plan = PLANS.find((item) => item.id === args.planId && item.amount > 0);
  if (!plan) throw new Error("This plan cannot be purchased online.");

  await connect();
  const user = await collections.users.findOne({ _id: new ObjectId(args.userId) });
  if (!user || !/^\S+@\S+\.\S+$/.test(user.email ?? "")) {
    throw new Error("Your account needs a valid email address before payment.");
  }
  const phoneDigits = String(user.phone ?? "").replace(/\D/g, "");
  const customerPhone =
    phoneDigits.length === 10
      ? phoneDigits
      : phoneDigits.length === 12 && phoneDigits.startsWith("91")
        ? phoneDigits.slice(2)
        : "9999999999";
  const siteUrl = cashfreeSiteUrl();
  const returnUrl = new URL("/profile/billing", siteUrl);
  returnUrl.searchParams.set("order_id", args.orderId);
  const response = await cfFetch<{ payment_session_id?: string }>("/orders", {
    method: "POST",
    headers: { "x-idempotency-key": crypto.randomUUID() },
    body: JSON.stringify({
      order_id: args.orderId,
      order_amount: Math.round(args.amount * 100) / 100,
      order_currency: "INR",
      customer_details: {
        customer_id: args.userId,
        customer_name: user.name ?? "Reader",
        customer_email: user.email,
        customer_phone: customerPhone,
      },
      order_meta: { return_url: returnUrl.toString() },
      order_note: `Retry ${args.invoiceNumber}`,
      order_tags: {
        gmi_user_id: args.userId,
        gmi_plan_id: args.planId,
        gmi_invoice_number: args.invoiceNumber,
        gmi_retry_of: args.retryOf,
      },
    }),
  });
  if (!response.payment_session_id) {
    throw new Error("Cashfree did not return a payment session.");
  }
  return { paymentSessionId: response.payment_session_id, mode: cashfreeMode() };
}

export async function setCashfreeAutoPay(
  userId: string,
  enabled: boolean,
): Promise<{ status: string; nextScheduleDate?: Date }> {
  if (!ObjectId.isValid(userId)) throw new Error("Sign in to manage Auto-Pay.");
  await connect();
  const userObjectId = new ObjectId(userId);
  const user = await collections.users.findOne({ _id: userObjectId });
  const subscription = user?.subscription as
    | {
        id?: string;
        cfId?: string;
        provider?: string;
        status?: string;
        autoPayEnabled?: boolean;
        currentPeriodEnd?: Date | string;
        nextScheduleDate?: Date | string;
      }
    | undefined;
  if (!subscription?.id || subscription.provider !== "cashfree") {
    throw new Error("No Cashfree mandate is available to manage.");
  }

  const currentStatus = String(subscription.status ?? "").toUpperCase();
  if (enabled && currentStatus === "ACTIVE" && subscription.autoPayEnabled === false) {
    const saved = await collections.users.updateOne(
      { _id: userObjectId, "subscription.id": subscription.id },
      { $set: { "subscription.autoPayEnabled": true, "subscription.updatedAt": new Date() } },
    );
    if (saved.matchedCount !== 1) {
      throw new Error("The subscription changed while Auto-Pay was being updated.");
    }
    return {
      status: currentStatus,
      ...(subscription.nextScheduleDate
        ? { nextScheduleDate: new Date(subscription.nextScheduleDate) }
        : {}),
    };
  }
  if (
    (currentStatus !== "ACTIVE" || enabled) &&
    enabled === (subscription.autoPayEnabled ?? (currentStatus === "ACTIVE"))
  ) {
    return {
      status: currentStatus,
      ...(subscription.nextScheduleDate
        ? { nextScheduleDate: new Date(subscription.nextScheduleDate) }
        : {}),
    };
  }
  if (enabled && !["CANCELLED", "PAUSED"].includes(currentStatus)) {
    throw new Error("This mandate cannot be reactivated from its current status.");
  }
  if (!enabled && currentStatus !== "ACTIVE") {
    throw new Error("Auto-Pay is not active for this mandate.");
  }

  const lock = await collections.users.updateOne(
    {
      _id: userObjectId,
      "subscription.id": subscription.id,
      "subscription.autopayLock": { $ne: true },
    },
    { $set: { "subscription.autopayLock": true } },
  );
  if (lock.modifiedCount !== 1) {
    throw new Error("Auto-Pay is already being updated. Refresh and try again.");
  }

  try {
    const current = await cfFetch<{
      next_schedule_date?: string | null;
      subscription_status?: string;
    }>(`/subscriptions/${encodeURIComponent(subscription.id)}`, { method: "GET" });
    const nextScheduleDate =
      typeof current.next_schedule_date === "string" &&
      Number.isFinite(new Date(current.next_schedule_date).getTime())
        ? new Date(current.next_schedule_date)
        : subscription.nextScheduleDate
          ? new Date(subscription.nextScheduleDate)
          : subscription.currentPeriodEnd
            ? new Date(subscription.currentPeriodEnd)
            : undefined;
    const action = enabled ? "ACTIVATE" : "CANCEL";
    const activationDate =
      nextScheduleDate && nextScheduleDate.getTime() > Date.now()
        ? nextScheduleDate.toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
    const result = await cfFetch<{
      subscription_status?: string;
      next_schedule_date?: string | null;
    }>(`/subscriptions/${encodeURIComponent(subscription.id)}/manage`, {
      method: "POST",
      headers: { "x-idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        subscription_id: subscription.id,
        action,
        ...(enabled ? { action_details: { next_scheduled_time: activationDate } } : {}),
      }),
    });
    const status = String(result.subscription_status ?? (enabled ? "ACTIVE" : "CANCELLED"))
      .toUpperCase()
      .replace(/[\s-]+/g, "_");
    const returnedSchedule =
      typeof result.next_schedule_date === "string" &&
      Number.isFinite(new Date(result.next_schedule_date).getTime())
        ? new Date(result.next_schedule_date)
        : nextScheduleDate;
    const update: Record<string, unknown> = {
      "subscription.status": status,
      "subscription.autoPayEnabled": enabled,
      "subscription.updatedAt": new Date(),
      "subscription.nextScheduleDate": returnedSchedule ?? null,
    };
    if (returnedSchedule) update["subscription.currentPeriodEnd"] = returnedSchedule;
    if (enabled) {
      update["subscription.cancelledAt"] = null;
    } else {
      update["subscription.cancelledAt"] = new Date();
    }
    const saved = await collections.users.updateOne(
      { _id: userObjectId, "subscription.id": subscription.id },
      { $set: update, $unset: { "subscription.autopayLock": "" } },
    );
    if (saved.matchedCount !== 1) {
      throw new Error("The subscription changed while Auto-Pay was being updated.");
    }
    return { status, ...(returnedSchedule ? { nextScheduleDate: returnedSchedule } : {}) };
  } catch (error) {
    await collections.users.updateOne(
      { _id: userObjectId, "subscription.id": subscription.id },
      { $unset: { "subscription.autopayLock": "" } },
    );
    throw error;
  }
}

export async function reconcileSubscription(subscriptionId: string): Promise<ReconcileStatus> {
  await connect();
  const user = await collections.users.findOne({
    $or: [
      { "subscription.id": subscriptionId },
      { "subscription.cfId": subscriptionId },
      { "pendingSubscription.id": subscriptionId },
      { "pendingSubscription.cfId": subscriptionId },
    ],
  });
  if (!user) return "failed";
  const isPendingUpgrade =
    user.pendingSubscription?.id === subscriptionId ||
    user.pendingSubscription?.cfId === subscriptionId;
  const activeRecord = isPendingUpgrade ? user.pendingSubscription : user.subscription;
  if (!activeRecord?.id) return "failed";
  let status: string;
  let nextScheduleDate: Date | undefined;
  try {
    const subscription = await cfFetch<{
      subscription_status?: string;
      next_schedule_date?: string | null;
    }>(
      `/subscriptions/${activeRecord.id}`,
      { method: "GET" },
    );
    status = String(subscription.subscription_status ?? "")
      .toUpperCase()
      .replace(/[\s-]+/g, "_");
    if (
      typeof subscription.next_schedule_date === "string" &&
      Number.isFinite(new Date(subscription.next_schedule_date).getTime())
    ) {
      nextScheduleDate = new Date(subscription.next_schedule_date);
    }
  } catch {
    return "pending";
  }
  const planId = activeRecord.planId;
  const now = new Date();
  const knownStatuses = new Set([
    "ACTIVE",
    "INITIALIZED",
    "PENDING",
    "BANK_APPROVAL_PENDING",
    "CANCELLED",
    "CUSTOMER_CANCELLED",
    "PAUSED",
    "CUSTOMER_PAUSED",
    "ON_HOLD",
    "COMPLETED",
    "EXPIRED",
    "LINK_EXPIRED",
    "CARD_EXPIRED",
    "FAILED",
  ]);
  if (!knownStatuses.has(status)) status = "PENDING";
  if (status === "ACTIVE") {
    if (isPendingUpgrade) {
      const current = user.subscription;
      if (!current?.id) {
        console.error("[cashfree] Premium Plus upgrade has no prior mandate to replace.", {
          userId: String(user._id),
          pendingSubscriptionId: activeRecord.id,
        });
        return "pending";
      }
      try {
        const oldSubscription = await cfFetch<{ subscription_status?: string }>(
          `/subscriptions/${encodeURIComponent(current.id)}`,
          { method: "GET" },
        );
        const oldStatus = String(oldSubscription.subscription_status ?? "")
          .toUpperCase()
          .replace(/[\s-]+/g, "_");
        if (!knownStatuses.has(oldStatus)) {
          console.error("[cashfree] Could not verify the previous mandate before upgrade.", {
            userId: String(user._id),
            previousSubscriptionId: current.id,
            providerStatus: oldStatus,
          });
          return "pending";
        }
        if (!["CANCELLED", "CUSTOMER_CANCELLED", "COMPLETED", "EXPIRED", "FAILED"].includes(oldStatus)) {
          await cfFetch(`/subscriptions/${encodeURIComponent(current.id)}/manage`, {
            method: "POST",
            headers: { "x-idempotency-key": crypto.randomUUID() },
            body: JSON.stringify({
              subscription_id: current.id,
              action: "CANCEL",
            }),
          });
          const cancelledSubscription = await cfFetch<{ subscription_status?: string }>(
            `/subscriptions/${encodeURIComponent(current.id)}`,
            { method: "GET" },
          );
          const cancelledStatus = String(cancelledSubscription.subscription_status ?? "")
            .toUpperCase()
            .replace(/[\s-]+/g, "_");
          if (!["CANCELLED", "CUSTOMER_CANCELLED", "COMPLETED", "EXPIRED", "FAILED"].includes(cancelledStatus)) {
            console.error("[cashfree] Previous mandate cancellation is not confirmed.", {
              userId: String(user._id),
              previousSubscriptionId: current.id,
              providerStatus: cancelledStatus,
            });
            return "pending";
          }
        }
      } catch (error) {
        console.error("[cashfree] Could not cancel the previous mandate during upgrade.", {
          userId: String(user._id),
          previousSubscriptionId: current.id,
          error,
        });
        return "pending";
      }
      const upgradeUpdate: Record<string, unknown> = {
        "subscription.id": activeRecord.id,
        "subscription.cfId": activeRecord.cfId ?? null,
        "subscription.provider": "cashfree",
        "subscription.planId": planId,
        "subscription.status": status,
        "subscription.autoPayEnabled": true,
        "subscription.updatedAt": now,
        plan: planId,
        planSince: now,
      };
      if (nextScheduleDate) {
        upgradeUpdate["subscription.nextScheduleDate"] = nextScheduleDate;
        upgradeUpdate["subscription.currentPeriodEnd"] = nextScheduleDate;
      }
      if (!isEditorial(user.role)) upgradeUpdate.role = "subscriber";
      const upgraded = await collections.users.updateOne(
        {
          _id: user._id,
          "subscription.id": current.id,
          "pendingSubscription.id": activeRecord.id,
        },
        {
          $set: upgradeUpdate,
          $unset: {
            pendingSubscription: "",
            "subscription.checkoutAbandonedAt": "",
            "subscription.expiresAt": "",
            "subscription.graceUntil": "",
            "subscription.cancelledAt": "",
            ...(!nextScheduleDate
              ? {
                  "subscription.nextScheduleDate": "",
                  "subscription.currentPeriodEnd": "",
                }
              : {}),
          },
        },
      );
      if (upgraded.matchedCount !== 1) return "pending";
    } else {
      const update: Record<string, unknown> = {
        "subscription.status": status,
        "subscription.provider": "cashfree",
        "subscription.autoPayEnabled": true,
        "subscription.updatedAt": now,
      };
      if (nextScheduleDate) {
        update["subscription.nextScheduleDate"] = nextScheduleDate;
        update["subscription.currentPeriodEnd"] = nextScheduleDate;
      }
      if (planId) {
        update.plan = planId;
        update.planSince = now;
      }
      if (!isEditorial(user.role)) update.role = "subscriber";
      await collections.users.updateOne(
        { _id: user._id },
        { $set: update, $unset: { "subscription.checkoutAbandonedAt": "" } },
      );
    }
    const plan = PLANS.find((item) => item.id === planId);
    if (plan && user.plan !== planId) {
      try {
        const noticeKey = `cashfree-subscription-active:${user._id}:${activeRecord.id}`;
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
  if (
    status === "CANCELLED" ||
    status === "CUSTOMER_CANCELLED" ||
    status === "COMPLETED" ||
    status === "EXPIRED" ||
    status === "LINK_EXPIRED" ||
    status === "CARD_EXPIRED"
  ) {
    if (isPendingUpgrade) {
      await collections.users.updateOne(
        { _id: user._id, "pendingSubscription.id": activeRecord.id },
        {
          $set: {
            "pendingSubscription.status": status,
            "pendingSubscription.autoPayEnabled": false,
            "pendingSubscription.updatedAt": now,
          },
        },
      );
      return "cancelled";
    }
    const update: Record<string, unknown> = {
      "subscription.status": status,
      "subscription.autoPayEnabled": false,
      "subscription.updatedAt": now,
    };
    if (nextScheduleDate) {
      update["subscription.nextScheduleDate"] = nextScheduleDate;
      update["subscription.currentPeriodEnd"] = nextScheduleDate;
    }
    const existingPeriodEnd =
      nextScheduleDate ??
      (user.subscription?.currentPeriodEnd
        ? new Date(user.subscription.currentPeriodEnd)
        : user.subscription?.expiresAt
          ? new Date(user.subscription.expiresAt)
          : null);
    const keepPaidPeriod =
      existingPeriodEnd && Number.isFinite(existingPeriodEnd.getTime()) && existingPeriodEnd > now;
    if (user.plan === planId && !keepPaidPeriod) {
      update.plan = "free";
      if (!isEditorial(user.role)) update.role = "reader";
    }
    await collections.users.updateOne(
      { _id: user._id },
      { $set: update, $unset: { "subscription.checkoutAbandonedAt": "" } },
    );
    return "cancelled";
  }
  if (isPendingUpgrade) {
    const update: Record<string, unknown> = {
      "pendingSubscription.status": status || "PENDING",
      "pendingSubscription.autoPayEnabled": false,
      "pendingSubscription.updatedAt": now,
    };
    if (nextScheduleDate) {
      update["pendingSubscription.nextScheduleDate"] = nextScheduleDate;
      update["pendingSubscription.currentPeriodEnd"] = nextScheduleDate;
    }
    await collections.users.updateOne(
      { _id: user._id, "pendingSubscription.id": activeRecord.id },
      {
        $set: update,
        ...(status === "INITIALIZED" ? {} : { $unset: { "pendingSubscription.checkoutAbandonedAt": "" } }),
      },
    );
    return [
      "INITIALIZED",
      "PENDING",
      "BANK_APPROVAL_PENDING",
      "PAUSED",
      "CUSTOMER_PAUSED",
      "ON_HOLD",
    ].includes(status)
      ? "pending"
      : "failed";
  }
  const update: Record<string, unknown> = {
    "subscription.status": status || "PENDING",
    "subscription.autoPayEnabled": false,
    "subscription.updatedAt": now,
  };
  if (nextScheduleDate) {
    update["subscription.nextScheduleDate"] = nextScheduleDate;
    update["subscription.currentPeriodEnd"] = nextScheduleDate;
  }
  await collections.users.updateOne(
    { _id: user._id },
    {
      $set: update,
      ...(status === "INITIALIZED" ? {} : { $unset: { "subscription.checkoutAbandonedAt": "" } }),
    },
  );
  return [
    "INITIALIZED",
    "PENDING",
    "BANK_APPROVAL_PENDING",
    "PAUSED",
    "CUSTOMER_PAUSED",
    "ON_HOLD",
  ].includes(status)
    ? "pending"
    : "failed";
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
  const pendingSubscription = user.pendingSubscription;
  const subscription =
    pendingSubscription?.id === subscriptionId || pendingSubscription?.cfId === subscriptionId
      ? pendingSubscription
      : user.subscription;
  if (subscription?.id !== subscriptionId && subscription?.cfId !== subscriptionId) {
    return "failed";
  }
  return awaitReconcile(subscription.id ?? subscriptionId, tries);
}

export async function abandonCashfreeCheckout(
  userId: string,
  subscriptionId: string,
): Promise<ReconcileStatus> {
  if (!ObjectId.isValid(userId)) return "failed";
  await connect();
  const user = await collections.users.findOne({ _id: new ObjectId(userId) });
  const pendingSubscription = user?.pendingSubscription;
  const isPendingUpgrade =
    pendingSubscription?.id === subscriptionId || pendingSubscription?.cfId === subscriptionId;
  const subscription = isPendingUpgrade ? pendingSubscription : user?.subscription;
  if (
    !user ||
    !subscription?.id ||
    (subscription.id !== subscriptionId && subscription.cfId !== subscriptionId)
  ) {
    return "failed";
  }

  const providerSubscription = await cfFetch<{ subscription_status?: string }>(
    `/subscriptions/${encodeURIComponent(subscription.id)}`,
    { method: "GET" },
  );
  const providerStatus = String(providerSubscription.subscription_status ?? "")
    .toUpperCase()
    .replace(/[\s-]+/g, "_");

  if (providerStatus !== "INITIALIZED") {
    return reconcileSubscription(subscription.id);
  }

  const abandonedAt = new Date();
  const updated = await collections.users.updateOne(
    {
      _id: user._id,
      [`${isPendingUpgrade ? "pendingSubscription" : "subscription"}.id`]: subscription.id,
      [`${isPendingUpgrade ? "pendingSubscription" : "subscription"}.status`]: { $ne: "ACTIVE" },
    },
    {
      $set: {
        [`${isPendingUpgrade ? "pendingSubscription" : "subscription"}.status`]: "INITIALIZED",
        [`${isPendingUpgrade ? "pendingSubscription" : "subscription"}.checkoutAbandonedAt`]: abandonedAt,
        [`${isPendingUpgrade ? "pendingSubscription" : "subscription"}.autoPayEnabled`]: false,
        [`${isPendingUpgrade ? "pendingSubscription" : "subscription"}.updatedAt`]: abandonedAt,
      },
    },
  );
  if (updated.modifiedCount === 1) return "cancelled";

  const latest = await collections.users.findOne({ _id: user._id });
  const latestSubscription = isPendingUpgrade ? latest?.pendingSubscription : latest?.subscription;
  return latestSubscription?.status === "ACTIVE" ? "success" : "pending";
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
