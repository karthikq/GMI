import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { collections, connect, type PaymentDoc } from "@/lib/db";
import { effectivePlan } from "@/lib/entitlements";
import { PLANS, type PlanId } from "@/lib/plans";
import { isEditorial } from "@/lib/roles";
import { reconcileSubscription, setCashfreeAutoPay } from "@/lib/cashfree";
import { billingPeriodEnd, inclusiveGst } from "@/lib/billingMath";

export { inclusiveGst } from "@/lib/billingMath";

const PAID_STATUSES = ["paid", "success", "completed"];
const REFUND_STATUSES = ["refunded", "refund"];
const FAILED_STATUSES = ["failed", "error", "cancelled", "canceled"];
const PENDING_STATUSES = ["pending", "created", "processing", "initiated"];
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export type BillingStatus = "paid" | "failed" | "refunded" | "pending";

export type BillingTransaction = {
  id: string;
  invoiceNumber: string;
  cashfreeOrderId?: string;
  cashfreePaymentId?: string;
  planId: string;
  planName: string;
  description: string;
  paymentMethod: string;
  paymentMethodDetails?: string;
  baseAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  totalAmount: number;
  refundAmount?: number;
  currency: string;
  status: BillingStatus;
  createdAt: string;
  billingPeriodStart?: string;
  billingPeriodEnd?: string;
  retryable: boolean;
};

export type BillingSummary = {
  year: number | "all";
  currentYear: number;
  planId: PlanId;
  planName: string;
  planAmount: number;
  billingCycle: string;
  subscriptionStatus: string;
  autoPayEnabled: boolean;
  nextRenewalDate?: string;
  paymentMethod: string;
  totalPaid: number;
  gstClaimable: number;
  chart: { label: string; year: number; month?: number; amount: number }[];
};

export type BillingTransactionPage = {
  transactions: BillingTransaction[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
};

function normalizedStatus(payment: PaymentDoc): BillingStatus {
  const status = String(payment.status ?? "").toLowerCase();
  if (REFUND_STATUSES.includes(status)) return "refunded";
  if (FAILED_STATUSES.includes(status)) return "failed";
  if (payment.verified === true && PAID_STATUSES.includes(status)) return "paid";
  return "pending";
}

function asIso(value: Date | string | undefined): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

function displayMethod(value: string | undefined): string {
  const method = String(value ?? "").trim().toLowerCase();
  if (method.includes("upi")) return "UPI";
  if (method.includes("card")) return "Card";
  if (method.includes("netbank") || method.includes("net bank") || method.includes("enach")) {
    return "Net Banking";
  }
  if (method.includes("wallet")) return "Wallet";
  if (method.includes("mandate") || method.includes("cashfree")) return "Auto-Pay";
  return method ? method.replace(/[_-]+/g, " ") : "Not recorded";
}

export function createBillingInvoiceNumber(orderId?: string, paymentId?: string): string {
  const year = new Date().getFullYear();
  const reference = (orderId ?? paymentId ?? randomBytes(8).toString("hex"))
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(-12)
    .toUpperCase();
  return `GMI-${year}-${reference || randomBytes(6).toString("hex").toUpperCase()}`;
}

function transactionView(payment: PaymentDoc): BillingTransaction {
  const totalAmount =
    typeof payment.totalAmount === "number"
      ? money(payment.totalAmount)
      : typeof payment.amount === "number"
        ? money(payment.amount)
        : 0;
  const computed = inclusiveGst(totalAmount);
  const planId = payment.planTier ?? payment.planId ?? "premium";
  const plan = PLANS.find((item) => item.id === planId);
  return {
    id: String(payment._id),
    invoiceNumber:
      payment.invoiceNumber ??
      createBillingInvoiceNumber(payment.cashfreeOrderId, payment.transactionId),
    ...(payment.cashfreeOrderId ?? payment.transactionId
      ? { cashfreeOrderId: payment.cashfreeOrderId ?? payment.transactionId }
      : {}),
    ...(payment.cashfreePaymentId ?? payment.providerPaymentId
      ? { cashfreePaymentId: payment.cashfreePaymentId ?? payment.providerPaymentId }
      : {}),
    planId,
    planName: plan?.name ?? planId,
    description: `${plan?.name ?? planId} subscription`,
    paymentMethod: displayMethod(payment.paymentMethod),
    ...(payment.paymentMethodDetails ? { paymentMethodDetails: payment.paymentMethodDetails } : {}),
    baseAmount: typeof payment.baseAmount === "number" ? money(payment.baseAmount) : computed.baseAmount,
    cgstAmount: typeof payment.cgstAmount === "number" ? money(payment.cgstAmount) : computed.cgstAmount,
    sgstAmount: typeof payment.sgstAmount === "number" ? money(payment.sgstAmount) : computed.sgstAmount,
    totalAmount,
    ...(typeof payment.refundAmount === "number" ? { refundAmount: money(payment.refundAmount) } : {}),
    currency: payment.currency && /^[A-Z]{3}$/.test(payment.currency) ? payment.currency : "INR",
    status: normalizedStatus(payment),
    createdAt: asIso(payment.paidAt ?? payment.createdAt) ?? new Date(0).toISOString(),
    ...(asIso(payment.billingPeriodStart)
      ? { billingPeriodStart: asIso(payment.billingPeriodStart) }
      : {}),
    ...(asIso(payment.billingPeriodEnd)
      ? { billingPeriodEnd: asIso(payment.billingPeriodEnd) }
      : {}),
    retryable: normalizedStatus(payment) === "failed",
  };
}

function yearFilter(year: string): { start: Date; end: Date } | null {
  if (year === "all") return null;
  if (!/^\d{4}$/.test(year)) throw new Error("Choose a valid billing year.");
  const numericYear = Number(year);
  if (numericYear < 2000 || numericYear > 2100) throw new Error("Choose a valid billing year.");
  return {
    start: new Date(Date.UTC(numericYear, 0, 1)),
    end: new Date(Date.UTC(numericYear + 1, 0, 1)),
  };
}

export async function getBillingSummary(userId: string, selectedYear: string): Promise<BillingSummary> {
  if (!ObjectId.isValid(userId)) throw new Error("Sign in to view billing history.");
  await connect();
  const userObjectId = new ObjectId(userId);
  let user = await collections.users.findOne({ _id: userObjectId });
  if (!user) throw new Error("Account not found.");

  const subscription = user.subscription as
    | {
        id?: string;
        provider?: string;
        planId?: string;
        status?: string;
        checkoutAbandonedAt?: Date | string;
        autoPayEnabled?: boolean;
        currentPeriodEnd?: Date | string;
        nextScheduleDate?: Date | string;
        expiresAt?: Date | string;
        paymentMethod?: string;
        updatedAt?: Date | string;
      }
    | undefined;
  const lastCheckedAt = subscription?.updatedAt
    ? new Date(subscription.updatedAt).getTime()
    : 0;
  if (
    subscription?.id &&
    subscription.provider === "cashfree" &&
    process.env.CASHFREE_API_KEY &&
    process.env.CASHFREE_API_SECRET &&
    (!Number.isFinite(lastCheckedAt) || Date.now() - lastCheckedAt > 5 * 60 * 1000)
  ) {
    await reconcileSubscription(subscription.id);
    user = await collections.users.findOne({ _id: userObjectId });
    if (!user) throw new Error("Account not found.");
  }

  yearFilter(selectedYear);
  const currentYear = new Date().getFullYear();
  const year = selectedYear === "all" ? "all" : Number(selectedYear);
  const userSubscription = user.subscription as typeof subscription;
  const planId = effectivePlan({
    plan: typeof user.plan === "string" ? user.plan : undefined,
    subscription: userSubscription,
  });
  const plan = PLANS.find((item) => item.id === planId) ?? PLANS[0];
  const providerStatus = String(userSubscription?.status ?? "INACTIVE").toUpperCase();
  const subscriptionStatus =
    providerStatus === "INITIALIZED" && userSubscription?.checkoutAbandonedAt
      ? "CANCELLED"
      : providerStatus;
  const autoPayEnabled =
    subscriptionStatus === "ACTIVE" && userSubscription?.autoPayEnabled !== false;
  const nextRenewalDate = asIso(
    userSubscription?.nextScheduleDate ??
      userSubscription?.currentPeriodEnd ??
      userSubscription?.expiresAt,
  );
  const paymentMethod = displayMethod(
    userSubscription?.paymentMethod ??
      (await collections.payments.findOne(
        {
          userId: userObjectId,
          provider: "cashfree",
          verified: true,
          status: { $in: PAID_STATUSES },
        },
        {
          sort: { paidAt: -1, createdAt: -1 },
          projection: { paymentMethod: 1 },
        },
      ))?.paymentMethod,
  );

  const amountExpr = { $ifNull: ["$totalAmount", { $ifNull: ["$amount", 0] }] };
  const statusExpr = { $toLower: { $ifNull: ["$status", ""] } };
  const cgstExpr = {
    $ifNull: [
      "$cgstAmount",
      { $round: [{ $multiply: [amountExpr, 9 / 118] }, 2] },
    ],
  };
  const sgstExpr = {
    $ifNull: [
      "$sgstAmount",
      { $round: [{ $multiply: [amountExpr, 9 / 118] }, 2] },
    ],
  };
  const refundExpr = {
    $cond: [
      { $in: [statusExpr, REFUND_STATUSES] },
      { $ifNull: ["$refundAmount", amountExpr] },
      0,
    ],
  };
  const buckets = await collections.payments
    .aggregate<{
      _id: { year: number; month: number; status: string; verified: boolean };
      amount: number;
      cgst: number;
      sgst: number;
      refund: number;
      refundGst: number;
    }>([
      {
        $match: {
          userId: userObjectId,
          provider: "cashfree",
          createdAt: { $type: "date" },
        },
      },
      {
        $project: {
          year: { $year: "$createdAt" },
          month: { $month: "$createdAt" },
          status: statusExpr,
          verified: { $eq: ["$verified", true] },
          amount: amountExpr,
          cgst: cgstExpr,
          sgst: sgstExpr,
          refund: refundExpr,
          refundGst: {
            $cond: [
              { $gt: [amountExpr, 0] },
              { $multiply: [{ $add: [cgstExpr, sgstExpr] }, { $divide: [refundExpr, amountExpr] }] },
              0,
            ],
          },
        },
      },
      {
        $group: {
          _id: {
            year: "$year",
            month: "$month",
            status: "$status",
            verified: "$verified",
          },
          amount: { $sum: "$amount" },
          cgst: { $sum: "$cgst" },
          sgst: { $sum: "$sgst" },
          refund: { $sum: "$refund" },
          refundGst: { $sum: "$refundGst" },
        },
      },
    ])
    .toArray();

  const spendByMonth = new Map<string, { amount: number; gst: number }>();
  for (const bucket of buckets) {
    if (
      bucket._id.verified !== true ||
      ![...PAID_STATUSES, ...REFUND_STATUSES].includes(bucket._id.status)
    ) {
      continue;
    }
    const key = `${bucket._id.year}-${bucket._id.month}`;
    const previous = spendByMonth.get(key) ?? { amount: 0, gst: 0 };
    const refunded = REFUND_STATUSES.includes(bucket._id.status);
    previous.amount += refunded ? Math.max(0, bucket.amount - bucket.refund) : bucket.amount;
    previous.gst += refunded
      ? Math.max(0, bucket.cgst + bucket.sgst - bucket.refundGst)
      : bucket.cgst + bucket.sgst;
    spendByMonth.set(key, previous);
  }

  const periodEntries = [...spendByMonth.entries()].filter(([key]) => {
    if (year === "all") return true;
    return Number(key.split("-")[0]) === year;
  });
  const totalPaid = money(periodEntries.reduce((sum, [, totals]) => sum + totals.amount, 0));
  const gstClaimable = money(periodEntries.reduce((sum, [, totals]) => sum + totals.gst, 0));
  let chart: BillingSummary["chart"];
  if (year === "all") {
    const annual = new Map<number, number>();
    for (const [key, totals] of spendByMonth) {
      const entryYear = Number(key.split("-")[0]);
      annual.set(entryYear, (annual.get(entryYear) ?? 0) + totals.amount);
    }
    chart = [...annual.entries()]
      .sort(([a], [b]) => a - b)
      .slice(-10)
      .map(([entryYear, amount]) => ({
        label: String(entryYear),
        year: entryYear,
        amount: money(amount),
      }));
  } else {
    chart = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const key = `${year}-${month}`;
      return {
        label: new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" })
          .format(new Date(Date.UTC(year, index, 1))),
        year,
        month,
        amount: money(spendByMonth.get(key)?.amount ?? 0),
      };
    });
  }

  return {
    year,
    currentYear,
    planId,
    planName: plan.name,
    planAmount: plan.amount,
    billingCycle: plan.amount > 0 ? "Monthly" : "Forever",
    subscriptionStatus,
    autoPayEnabled,
    ...(nextRenewalDate ? { nextRenewalDate } : {}),
    paymentMethod,
    totalPaid,
    gstClaimable,
    chart,
  };
}

export async function getBillingTransactions(
  userId: string,
  options: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
    year?: string;
    sort?: string;
  } = {},
): Promise<BillingTransactionPage> {
  if (!ObjectId.isValid(userId)) throw new Error("Sign in to view billing history.");
  await connect();
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options.pageSize ?? 10)));
  const clauses: Record<string, unknown>[] = [
    { userId: new ObjectId(userId), provider: "cashfree" },
  ];
  const range = yearFilter(options.year ?? "all");
  if (range) clauses.push({ createdAt: { $gte: range.start, $lt: range.end } });

  const status = String(options.status ?? "all").toLowerCase();
  if (status === "paid") {
    clauses.push({ verified: true, status: { $in: PAID_STATUSES } });
  } else if (status === "failed") {
    clauses.push({ status: { $in: FAILED_STATUSES } });
  } else if (status === "refunded") {
    clauses.push({ status: { $in: REFUND_STATUSES } });
  } else if (status === "pending") {
    clauses.push({ status: { $in: PENDING_STATUSES } });
  } else if (status !== "all") {
    throw new Error("Choose a valid payment status.");
  }

  const search = String(options.search ?? "").trim().slice(0, 80);
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const expression = { $regex: escaped, $options: "i" };
    clauses.push({
      $or: [
        { invoiceNumber: expression },
        { transactionId: expression },
        { cashfreeOrderId: expression },
        { cashfreePaymentId: expression },
        { providerPaymentId: expression },
        { planId: expression },
        { planTier: expression },
      ],
    });
  }
  const filter = { $and: clauses };
  const total = await collections.payments.countDocuments(filter);
  const sortBy = String(options.sort ?? "date_desc");
  const rows = await collections.payments
    .aggregate<PaymentDoc>([
      { $match: filter },
      { $addFields: { _billingSortAmount: { $ifNull: ["$totalAmount", { $ifNull: ["$amount", 0] }] } } },
      {
        $sort:
          sortBy === "amount_asc"
            ? { _billingSortAmount: 1, createdAt: -1 }
            : sortBy === "amount_desc"
              ? { _billingSortAmount: -1, createdAt: -1 }
              : sortBy === "date_asc"
                ? { createdAt: 1 }
                : { createdAt: -1 },
      },
      { $skip: (page - 1) * pageSize },
      { $limit: pageSize },
      { $project: { _billingSortAmount: 0 } },
    ])
    .toArray();
  const pages = Math.ceil(total / pageSize);
  return {
    transactions: rows.map(transactionView),
    page,
    pageSize,
    total,
    pages,
  };
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const result = String(value).trim();
  return result ? result.slice(0, 160) : undefined;
}

function numeric(value: unknown): number | undefined {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount >= 0 ? money(amount) : undefined;
}

function paymentMethodDetails(methodValue: unknown, groupValue: unknown): {
  method: string;
  details?: string;
} {
  const group = String(groupValue ?? "").toLowerCase();
  const methods = record(methodValue);
  const entry =
    (methods && (record(methods.upi) ?? record(methods.card) ?? record(methods.enach) ?? record(methods.netbanking) ?? record(methods.wallet))) ??
    null;
  if (group.includes("upi") || methods?.upi) {
    const upiId = text(entry?.upi_id);
    const masked = upiId?.replace(/^(.).+(@.+)$/, "$1***$2");
    return { method: "UPI", ...(masked ? { details: masked } : {}) };
  }
  if (group.includes("card") || methods?.card) {
    const network = text(entry?.card_network)?.toUpperCase();
    const number = text(entry?.card_number);
    const lastFour = number?.match(/(\d{4})$/)?.[1];
    return {
      method: "Card",
      ...(network || lastFour
        ? { details: [network, lastFour ? `ending ${lastFour}` : undefined].filter(Boolean).join(" · ") }
        : {}),
    };
  }
  if (group.includes("wallet") || methods?.wallet) {
    return { method: "Wallet", ...(text(entry?.provider) ? { details: text(entry?.provider) } : {}) };
  }
  if (group.includes("netbank") || group.includes("enach") || methods?.netbanking || methods?.enach) {
    const bank = text(entry?.bank_name ?? entry?.account_bank_code);
    return { method: "Net Banking", ...(bank ? { details: bank } : {}) };
  }
  return { method: displayMethod(text(groupValue)) };
}

function dateValue(value: unknown): Date | undefined {
  if (typeof value !== "string" && !(value instanceof Date)) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

export async function syncCashfreeBillingWebhook(payload: unknown): Promise<void> {
  const root = record(payload);
  const data = record(root?.data);
  const eventType = String(root?.type ?? "").toUpperCase();
  if (!data || !eventType) return;

  if (
    eventType === "REFUND_STATUS_WEBHOOK" ||
    eventType === "AUTO_REFUND_STATUS_WEBHOOK" ||
    eventType === "SUBSCRIPTION_REFUND_STATUS"
  ) {
    const refund = record(data.refund ?? data.auto_refund) ?? data;
    const refundStatus = String(refund.refund_status ?? "").toUpperCase();
    const orderId = text(refund.order_id ?? refund.cf_order_id ?? data.cf_order_id);
    const paymentId = text(refund.cf_payment_id ?? refund.payment_id);
    const refundId = text(refund.cf_refund_id ?? refund.refund_id ?? data.cf_refund_id);
    if (!orderId && !paymentId) return;
    const payment = await collections.payments.findOne({
      provider: "cashfree",
      $or: [
        ...(orderId ? [{ cashfreeOrderId: orderId }, { transactionId: orderId }] : []),
        ...(paymentId ? [{ cashfreePaymentId: paymentId }, { providerPaymentId: paymentId }] : []),
      ],
    });
    if (!payment || refundStatus !== "SUCCESS") return;
    const total = numeric(payment.totalAmount ?? payment.amount) ?? 0;
    const priorRefund = numeric(payment.refundAmount) ?? 0;
    const refundAmount = Math.min(Math.max(0, total - priorRefund), numeric(refund.refund_amount) ?? total);
    const now = dateValue(refund.processed_at ?? root?.event_time) ?? new Date();
    const refundFilter: Record<string, unknown> = { _id: payment._id };
    if (refundId) refundFilter.refundEventIds = { $ne: refundId };
    const refundUpdate: Record<string, unknown> = {
      $set: {
        status: "refunded",
        refundStatus: "success",
        refundedAt: now,
        updatedAt: new Date(),
      },
    };
    if (refundId) {
      refundUpdate.$inc = { refundAmount };
      refundUpdate.$addToSet = { refundEventIds: refundId };
    } else {
      refundUpdate.$max = { refundAmount: Math.max(priorRefund, refundAmount) };
    }
    const refundResult = await collections.payments.updateOne(refundFilter, refundUpdate);
    if (refundResult.modifiedCount !== 1) return;
    const updatedPayment = await collections.payments.findOne({ _id: payment._id });
    const cumulativeRefund = Math.min(total, numeric(updatedPayment?.refundAmount) ?? refundAmount);
    if (
      total > 0 &&
      cumulativeRefund >= total &&
      payment.userId &&
      payment.planId
    ) {
      const user = await collections.users.findOne({ _id: payment.userId });
      if (user?.plan === payment.planId) {
        if (
          user.subscription?.provider === "cashfree" &&
          user.subscription?.id &&
          String(user.subscription.status ?? "").toUpperCase() === "ACTIVE"
        ) {
          await setCashfreeAutoPay(String(user._id), false);
        }
        const update: Record<string, unknown> = {
          plan: "free",
          planSince: new Date(),
          "subscription.status": "CANCELLED",
          "subscription.autoPayEnabled": false,
          "subscription.currentPeriodEnd": new Date(),
          "subscription.cancelledAt": new Date(),
          "subscription.updatedAt": new Date(),
        };
        if (!isEditorial(user.role)) update.role = "reader";
        await collections.users.updateOne({ _id: user._id }, { $set: update });
      }
    }
    return;
  }

  const paymentEvent =
    eventType === "PAYMENT_SUCCESS_WEBHOOK" ||
    eventType === "PAYMENT_FAILED_WEBHOOK" ||
    eventType === "PAYMENT_USER_DROPPED_WEBHOOK" ||
    eventType === "SUBSCRIPTION_PAYMENT_SUCCESS" ||
    eventType === "SUBSCRIPTION_PAYMENT_FAILED" ||
    eventType === "SUBSCRIPTION_PAYMENT_CANCELLED";
  if (!paymentEvent) return;

  const order = record(data.order);
  const paymentData = record(data.payment) ?? data;
  const subscriptionDetails = record(data.subscription_details ?? data.subscription);
  const orderId = text(order?.order_id ?? data.cf_order_id ?? data.order_id);
  const paymentId = text(paymentData.cf_payment_id ?? data.cf_payment_id ?? data.payment_id);
  if (!orderId && !paymentId) return;

  const existing = await collections.payments.findOne({
    provider: "cashfree",
    $or: [
      ...(orderId ? [{ cashfreeOrderId: orderId }, { transactionId: orderId }] : []),
      ...(paymentId ? [{ cashfreePaymentId: paymentId }, { providerPaymentId: paymentId }] : []),
    ],
  });
  if (existing && normalizedStatus(existing) === "refunded") return;

  const tags = record(order?.order_tags);
  const subscriptionId = text(
    data.subscription_id ??
      subscriptionDetails?.subscription_id ??
      subscriptionDetails?.cf_subscription_id,
  );
  let user =
    existing?.userId
      ? await collections.users.findOne({ _id: existing.userId })
      : subscriptionId
        ? await collections.users.findOne({
            $or: [
              { "subscription.id": subscriptionId },
              { "subscription.cfId": subscriptionId },
            ],
          })
        : null;
  const taggedUserId = text(tags?.gmi_user_id);
  if (!user && taggedUserId && ObjectId.isValid(taggedUserId)) {
    user = await collections.users.findOne({ _id: new ObjectId(taggedUserId) });
  }
  const planValue = existing?.planId ?? text(tags?.gmi_plan_id) ?? user?.subscription?.planId;
  const plan = PLANS.find((item) => item.id === planValue && item.amount > 0);
  if (!user || !plan) return;

  const eventStatus =
    eventType === "PAYMENT_SUCCESS_WEBHOOK" || eventType === "SUBSCRIPTION_PAYMENT_SUCCESS"
      ? "paid"
      : "failed";
  if (existing && normalizedStatus(existing) === "paid" && eventStatus === "failed") return;
  const amount =
    numeric(paymentData.payment_amount ?? data.payment_amount ?? order?.order_amount) ??
    numeric(existing?.totalAmount ?? existing?.amount);
  if (amount === undefined || amount <= 0) return;
  const tax = inclusiveGst(amount);
  const method = paymentMethodDetails(
    paymentData.payment_method ??
      record(paymentData.authorization_details)?.payment_method,
    paymentData.payment_group,
  );
  const paidAt =
    dateValue(paymentData.payment_time ?? data.payment_initiated_date ?? root?.event_time) ??
    new Date();
  const periodEnd = billingPeriodEnd(paidAt);
  const invoiceNumber =
    existing?.invoiceNumber ??
    text(tags?.gmi_invoice_number) ??
    createBillingInvoiceNumber(orderId, paymentId);
  const now = new Date();
  const selector = existing
    ? { _id: existing._id }
    : orderId
      ? { provider: "cashfree" as const, cashfreeOrderId: orderId }
      : { provider: "cashfree" as const, cashfreePaymentId: paymentId! };
  const insertFields = {
    provider: "cashfree" as const,
    invoiceNumber,
    transactionId: orderId ?? paymentId,
    userId: user._id,
    planId: plan.id,
    planTier: plan.id,
    createdAt: dateValue(root?.event_time) ?? now,
  };
  const setFields: Record<string, unknown> = {
    amount,
    baseAmount: tax.baseAmount,
    cgstAmount: tax.cgstAmount,
    sgstAmount: tax.sgstAmount,
    totalAmount: amount,
    currency: text(paymentData.payment_currency ?? order?.order_currency) ?? "INR",
    status: eventStatus,
    verified: eventStatus === "paid",
    paymentMethod: method.method,
    ...(method.details ? { paymentMethodDetails: method.details } : {}),
    ...(paymentId ? { cashfreePaymentId: paymentId, providerPaymentId: paymentId } : {}),
    ...(orderId ? { cashfreeOrderId: orderId } : {}),
    ...(eventStatus === "paid" ? { paidAt, verifiedAt: now } : {}),
    billingPeriodStart: paidAt,
    billingPeriodEnd: periodEnd,
    updatedAt: now,
  };
  await collections.payments.updateOne(
    selector,
    {
      $set: setFields,
      $setOnInsert: insertFields,
    },
    { upsert: true },
  );

  if (eventStatus === "paid") {
    const userUpdate: Record<string, unknown> = {
      plan: plan.id,
      planSince: paidAt,
      "subscription.planId": plan.id,
      "subscription.provider": "cashfree",
      "subscription.currentPeriodEnd": periodEnd,
      "subscription.updatedAt": now,
    };
    const subscriptionEvent = eventType.startsWith("SUBSCRIPTION_PAYMENT_");
    if (subscriptionEvent) {
      userUpdate["subscription.status"] = "ACTIVE";
      userUpdate["subscription.autoPayEnabled"] = true;
      userUpdate["subscription.nextScheduleDate"] = periodEnd;
    } else if (!user.subscription?.id) {
      userUpdate["subscription.status"] = "CANCELLED";
      userUpdate["subscription.autoPayEnabled"] = false;
      userUpdate["subscription.nextScheduleDate"] = null;
    } else if (String(user.subscription.status ?? "").toUpperCase() !== "ACTIVE") {
      userUpdate["subscription.autoPayEnabled"] = false;
      userUpdate["subscription.nextScheduleDate"] = null;
    }
    if (!isEditorial(user.role)) userUpdate.role = "subscriber";
    await collections.users.updateOne({ _id: user._id }, { $set: userUpdate });
  } else if (eventType.startsWith("SUBSCRIPTION_PAYMENT_")) {
    const userUpdate: Record<string, unknown> = {
      "subscription.status": "ON_HOLD",
      "subscription.autoPayEnabled": false,
      "subscription.updatedAt": now,
    };
    if (!user.subscription?.currentPeriodEnd) {
      userUpdate["subscription.currentPeriodEnd"] = paidAt;
    }
    await collections.users.updateOne({ _id: user._id }, { $set: userUpdate });
  }
}
