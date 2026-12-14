import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { sendPlanConfirmEmail } from "@/lib/email";
import { PLANS, type PlanId } from "@/lib/plans";
import { configuredPaymentProvider, payuSubscriptionsEnabled } from "@/lib/paymentProvider";
import { payuRequestHash, verifyPayuResponseHash } from "@/lib/payuHash";
import { isEditorial } from "@/lib/roles";

export type PayuStatus = "success" | "pending" | "failed" | "cancelled";
export type PayuFields = Record<string, string>;

type PaymentRecord = {
  _id: ObjectId;
  provider: string;
  transactionId: string;
  providerPaymentId?: string;
  userId: ObjectId;
  planId: PlanId;
  amount: number;
  currency: string;
  status: string;
  paymentMethod?: string;
  verifiedAt?: Date;
  responseHashVerifiedAt?: Date;
  processingAt?: Date;
  activatedAt?: Date;
  refundStatus?: string;
  createdAt: Date;
  updatedAt: Date;
};

const PAYU_TEST_CHECKOUT = "https://test.payu.in/_payment";
const PAYU_LIVE_CHECKOUT = "https://secure.payu.in/_payment";
const PAYU_POSTSERVICE = {
  test: "https://test.payu.in/merchant/postservice.php?form=2",
  production: "https://info.payu.in/merchant/postservice.php?form=2",
} as const;
const MAX_FORM_BODY = 24_000;

function payuEnvironment(): "test" | "production" {
  const environment = process.env.PAYU_ENV ?? "test";
  if (environment !== "test" && environment !== "production") {
    throw new PaymentError("PAYU_ENV must be either test or production.", 503);
  }
  return environment;
}

export class PaymentError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
    readonly transactionId?: string,
  ) {
    super(message);
    this.name = "PaymentError";
  }
}

function credentials(requireEnabled = true) {
  if (requireEnabled && process.env.PAYU_ENABLED !== "true") {
    throw new PaymentError("PayU payments are not enabled.", 503);
  }
  const key = process.env.PAYU_MERCHANT_KEY;
  const salt = process.env.PAYU_MERCHANT_SALT;
  if (!key || !salt) throw new PaymentError("PayU is not configured.", 503);
  return { key, salt };
}

export function payuCheckoutUrl(): string {
  return payuEnvironment() === "production" ? PAYU_LIVE_CHECKOUT : PAYU_TEST_CHECKOUT;
}

export function isAllowedPayuCheckoutUrl(value: string): boolean {
  return value === PAYU_TEST_CHECKOUT || value === PAYU_LIVE_CHECKOUT;
}

function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

function safeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, 60) || "Reader";
}

function siteUrl(): string {
  const value = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new PaymentError("SITE_URL is not a valid URL.", 503);
  }
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new PaymentError("SITE_URL must be a site origin without credentials or a path.", 503);
  }
  if (payuEnvironment() === "production" && url.protocol !== "https:") {
    throw new PaymentError("Production PayU callbacks require an HTTPS SITE_URL.", 503);
  }
  return value;
}

export async function createPayuCheckout(input: {
  userId: string;
  planId: string;
  customer: { name: string; email: string; phone?: string };
}): Promise<{ transactionId: string; checkoutUrl: string; fields: PayuFields }> {
  if (configuredPaymentProvider() !== "payu") {
    throw new PaymentError("PayU is not the selected payment provider.", 409);
  }
  if (payuSubscriptionsEnabled()) {
    throw new PaymentError(
      "Recurring billing is disabled. This checkout supports one-time monthly purchases only.",
      503,
    );
  }
  const { key, salt } = credentials();
  if (!ObjectId.isValid(input.userId)) throw new PaymentError("Sign in to subscribe.", 401);
  const plan = PLANS.find((item) => item.id === input.planId && item.amount > 0);
  if (!plan) throw new PaymentError("That plan can't be purchased online.");
  const phone = String(input.customer.phone ?? "").trim();
  if (phone.length > 32) throw new PaymentError("Phone number is too long.");
  const site = siteUrl();
  await connect();

  const userId = new ObjectId(input.userId);
  const user = await collections.users.findOne({ _id: userId });
  if (!user) throw new PaymentError("Your account could not be found.", 401);
  if (!/^\S+@\S+\.\S+$/.test(input.customer.email)) {
    throw new PaymentError("Your account does not have a valid email address.", 400);
  }
  const legacySubscription = user.subscription as
    | { id?: string; status?: string; provider?: string }
    | undefined;
  if (
    legacySubscription?.id &&
    legacySubscription.provider !== "payu" &&
    !["CANCELLED", "COMPLETED", "EXPIRED"].includes(
      String(legacySubscription.status ?? "").toUpperCase(),
    )
  ) {
    throw new PaymentError(
      "A legacy recurring mandate may still be active. Cancel it with the original provider or your bank before starting a PayU payment.",
      409,
    );
  }

  const now = new Date();
  const recentAttempts = await collections.payments.countDocuments({
    userId,
    provider: "payu",
    createdAt: { $gte: new Date(now.getTime() - 60 * 60 * 1000) },
  });
  if (recentAttempts >= 5) {
    throw new PaymentError("Too many payment attempts. Please wait before trying again.", 429);
  }
  const pending = await collections.payments.findOne({
    userId,
    provider: "payu",
    status: { $in: ["pending", "processing"] },
  });
  if (pending) {
    throw new PaymentError(
      "A payment is already awaiting confirmation. Check its status before retrying.",
      409,
      pending.transactionId,
    );
  }

  const transactionId = `GMI${Date.now().toString(36)}${crypto.randomBytes(6).toString("hex")}`.slice(0, 25);
  const amount = plan.amount;
  const fields: PayuFields = {
    key,
    txnid: transactionId,
    amount: formatAmount(amount),
    productinfo: `GMI ${plan.name} Monthly`,
    firstname: safeName(input.customer.name),
    email: input.customer.email.trim().toLowerCase(),
    phone,
    surl: `${site}/api/payments/payu/callback/success`,
    furl: `${site}/api/payments/payu/callback/failure`,
    curl: `${site}/api/payments/payu/callback/failure`,
    udf1: "",
    udf2: "",
    udf3: "",
    udf4: "",
    udf5: "",
  };
  fields.hash = payuRequestHash(fields, salt);

  if (phone) {
    const profileUpdate = await collections.users.updateOne(
      { _id: userId },
      { $set: { phone } },
    );
    if (profileUpdate.matchedCount !== 1) {
      throw new PaymentError("Your account could not be found.", 401);
    }
  }

  try {
    await collections.payments.insertOne({
      provider: "payu",
      transactionId,
      userId,
      planId: plan.id,
      amount,
      currency: "INR",
      status: "pending",
      refundStatus: "none",
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      const existing = await collections.payments.findOne({
        userId,
        provider: "payu",
        status: { $in: ["pending", "processing"] },
      });
      throw new PaymentError(
        "A payment is already awaiting confirmation. Check its status before retrying.",
        409,
        existing?.transactionId,
      );
    }
    throw error;
  }

  return { transactionId, checkoutUrl: payuCheckoutUrl(), fields };
}

function payuServiceUrl(): string {
  return PAYU_POSTSERVICE[payuEnvironment()];
}

async function postPayuCommand(params: URLSearchParams): Promise<Record<string, unknown>> {
  const response = await fetch(payuServiceUrl(), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: params,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("PayU verification service returned an error.");
  const data = (await response.json()) as Record<string, unknown>;
  return data;
}

type PayuGatewayTransaction = Record<string, unknown> & {
  txnid?: string;
  status?: string;
  unmappedstatus?: string;
  mihpayid?: string | number;
  amount?: string | number;
  amt?: string | number;
  transaction_amount?: string | number;
  mode?: string;
  error?: string;
};

async function verifyWithPayu(transactionId: string): Promise<PayuGatewayTransaction | null> {
  const { key, salt } = credentials(false);
  const command = "verify_payment";
  const hash = crypto.createHash("sha512").update([key, command, transactionId, salt].join("|"), "utf8").digest("hex");
  const result = await postPayuCommand(
    new URLSearchParams({ key, command, var1: transactionId, hash }),
  );
  if (result.status !== 1) return null;
  const details = result.transaction_details;
  if (!details || typeof details !== "object") return null;
  const transaction = (details as Record<string, unknown>)[transactionId];
  return transaction && typeof transaction === "object"
    ? (transaction as PayuGatewayTransaction)
    : null;
}

function numericAmount(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function timeFrom(value: unknown): number | null {
  if (value instanceof Date) return value.getTime();
  if (typeof value !== "string") return null;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

function nextMonthlyExpiry(current: unknown, now: Date): Date {
  const oldExpiry = timeFrom(current);
  const anchor = new Date(Math.max(oldExpiry ?? -Infinity, now.getTime()));
  const monthEnd = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.min(anchor.getUTCDate(), monthEnd);
  return new Date(
    Date.UTC(
      anchor.getUTCFullYear(),
      anchor.getUTCMonth() + 1,
      day,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

function mapGatewayStatus(transaction: PayuGatewayTransaction): PayuStatus {
  const status = String(transaction.status ?? "").toLowerCase();
  const unmapped = String(transaction.unmappedstatus ?? "").toLowerCase();
  if (status === "success" && unmapped === "captured") return "success";
  if (status === "cancelled" || unmapped === "usercancelled") return "cancelled";
  if (status === "failure" || ["failed", "bounced", "dropped"].includes(unmapped)) return "failed";
  return "pending";
}

async function activatePayment(payment: PaymentRecord): Promise<boolean> {
  const user = await collections.users.findOne({ _id: payment.userId });
  if (!user) throw new Error("Payment owner no longer exists.");
  const previous = user.subscription as
    | {
        id?: string;
        cfId?: string;
        planId?: string;
        provider?: string;
        status?: string;
        currentPeriodEnd?: Date | string;
        expiresAt?: Date | string;
      }
    | undefined;
  if (
    previous?.id &&
    previous.provider !== "payu" &&
    !["CANCELLED", "COMPLETED", "EXPIRED"].includes(String(previous.status ?? "").toUpperCase())
  ) {
    throw new Error("An active legacy recurring mandate prevents PayU activation.");
  }
  const expiry = nextMonthlyExpiry(previous?.currentPeriodEnd ?? previous?.expiresAt, new Date());
  const plan = PLANS.find((item) => item.id === payment.planId);
  const update: Record<string, unknown> = {
    plan: payment.planId,
    planSince: user.plan === payment.planId ? user.planSince ?? new Date() : new Date(),
    "subscription.provider": "payu",
    "subscription.status": "ACTIVE",
    "subscription.planId": payment.planId,
    "subscription.currentPeriodEnd": expiry,
    "subscription.expiresAt": expiry,
    "subscription.lastPaymentId": payment.transactionId,
    "subscription.updatedAt": new Date(),
  };
  if (previous?.id && previous.provider !== "payu") {
    update["subscription.legacyCashfree"] = {
      id: previous.id,
      ...(previous.cfId ? { cfId: previous.cfId } : {}),
      ...(previous.planId ? { planId: previous.planId } : {}),
      status: previous.status,
    };
  }
  if (!isEditorial(String(user.role ?? ""))) update.role = "subscriber";

  const updated = await collections.users.updateOne(
    {
      _id: payment.userId,
      "subscription.lastPaymentId": { $ne: payment.transactionId },
    },
    {
      $set: update,
      ...(previous?.id && previous.provider !== "payu"
        ? { $unset: { "subscription.id": "", "subscription.cfId": "" } }
        : {}),
    },
  );
  if (updated.modifiedCount === 0) {
    const alreadyApplied = await collections.users.findOne({
      _id: payment.userId,
      "subscription.lastPaymentId": payment.transactionId,
      plan: payment.planId,
    });
    if (!alreadyApplied) throw new Error("Subscription activation could not be completed.");
  } else if (plan && user.plan !== payment.planId) {
    try {
      await sendPlanConfirmEmail(user.email, user.name ?? user.email, plan);
    } catch {}
  }
  return true;
}

async function recordCallbackHashVerified(payment: PaymentRecord): Promise<void> {
  const now = new Date();
  await collections.payments.updateOne(
    { _id: payment._id, status: { $in: ["pending", "processing"] } },
    { $set: { responseHashVerifiedAt: now, updatedAt: now } },
  );
}

export async function reconcilePayuPayment(
  transactionId: string,
  requireValidatedCallback = true,
): Promise<PayuStatus> {
  await connect();
  if (!/^[A-Za-z0-9_-]{8,25}$/.test(transactionId)) return "failed";
  const payment = (await collections.payments.findOne({
    provider: "payu",
    transactionId,
  })) as PaymentRecord | null;
  if (!payment) return "failed";
  if (payment.status === "success") return "success";
  if (payment.status === "failed") return "failed";
  if (payment.status === "cancelled") return "cancelled";
  if (requireValidatedCallback && !payment.responseHashVerifiedAt) return "pending";

  let gateway: PayuGatewayTransaction | null;
  try {
    gateway = await verifyWithPayu(transactionId);
  } catch {
    return "pending";
  }
  if (!gateway || String(gateway.txnid ?? "") !== transactionId) return "pending";
  const gatewayAmount = numericAmount(
    gateway.transaction_amount ?? gateway.amt ?? gateway.amount,
  );
  if (gatewayAmount === null || Math.round(gatewayAmount * 100) !== Math.round(payment.amount * 100)) {
    await collections.payments.updateOne(
      { _id: payment._id, status: { $in: ["pending", "processing"] } },
      {
        $set: {
          status: "failed",
          failureCode: "verification_mismatch",
          verifiedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
    return "failed";
  }
  const status = mapGatewayStatus(gateway);
  const now = new Date();
  if (status === "pending") return status;

  const providerPaymentId =
    gateway.mihpayid === undefined ? undefined : String(gateway.mihpayid).trim().slice(0, 100);
  if (status !== "success") {
    await collections.payments.updateOne(
      { _id: payment._id, status: { $in: ["pending", "processing"] } },
      {
        $set: {
          status,
          ...(providerPaymentId ? { providerPaymentId } : {}),
          paymentMethod: typeof gateway.mode === "string" ? gateway.mode.slice(0, 40) : undefined,
          verifiedAt: now,
          updatedAt: now,
        },
      },
    );
    return status;
  }

  const staleBefore = new Date(now.getTime() - 2 * 60 * 1000);
  const claim = await collections.payments.updateOne(
    {
      _id: payment._id,
      $or: [
        { status: "pending" },
        { status: "processing", processingAt: { $lt: staleBefore } },
        { status: "processing", processingAt: { $exists: false } },
      ],
    },
    {
      $set: {
        status: "processing",
        processingAt: now,
        providerPaymentId,
        paymentMethod: typeof gateway.mode === "string" ? gateway.mode.slice(0, 40) : undefined,
        verifiedAt: now,
        updatedAt: now,
      },
    },
  );
  if (claim.modifiedCount === 0) {
    const latest = await collections.payments.findOne({ _id: payment._id });
    return latest?.status === "success" ? "success" : "pending";
  }

  try {
    await activatePayment(payment);
    await collections.payments.updateOne(
      { _id: payment._id, status: "processing" },
      { $set: { status: "success", activatedAt: new Date(), updatedAt: new Date() } },
    );
    return "success";
  } catch (error) {
    await collections.payments.updateOne(
      { _id: payment._id, status: "processing" },
      { $set: { processingAt: new Date(0), updatedAt: new Date() } },
    );
    throw error;
  }
}

export async function acceptPayuCallback(fields: PayuFields): Promise<PayuStatus> {
  const { key, salt } = credentials(false);
  if (fields.key !== key || !fields.txnid || !verifyPayuResponseHash(fields, salt)) {
    throw new PaymentError("Invalid PayU response hash.", 401);
  }
  if (!/^[A-Za-z0-9_-]{8,25}$/.test(fields.txnid)) {
    throw new PaymentError("Invalid transaction ID.");
  }
  await connect();
  const payment = (await collections.payments.findOne({
    provider: "payu",
    transactionId: fields.txnid,
  })) as PaymentRecord | null;
  if (!payment) throw new PaymentError("Unknown transaction.", 404);
  if (
    Math.round(Number(fields.amount) * 100) !== Math.round(payment.amount * 100) ||
    !Number.isFinite(Number(fields.amount))
  ) {
    await collections.payments.updateOne(
      { _id: payment._id, status: { $in: ["pending", "processing"] } },
      { $set: { status: "failed", failureCode: "callback_amount_mismatch", updatedAt: new Date() } },
    );
    return "failed";
  }
  await recordCallbackHashVerified(payment);
  return reconcilePayuPayment(fields.txnid);
}

export async function refundPayuPayment(input: {
  transactionId: string;
  amount?: number;
  remarks?: string;
}): Promise<{ status: "pending"; requestId?: string }> {
  const { key, salt } = credentials(false);
  await connect();
  const payment = (await collections.payments.findOne({
    provider: "payu",
    transactionId: input.transactionId,
    status: "success",
  })) as PaymentRecord | null;
  if (!payment || !payment.providerPaymentId) {
    throw new PaymentError("Only verified PayU payments can be refunded.", 404);
  }
  const amount = input.amount ?? payment.amount;
  if (!Number.isFinite(amount) || amount <= 0 || amount > payment.amount) {
    throw new PaymentError("Refund amount must be greater than zero and no more than the payment amount.");
  }
  const token = crypto.randomBytes(11).toString("hex");
  const now = new Date();
  const claimed = await collections.payments.updateOne(
    {
      _id: payment._id,
      $or: [
        { refundStatus: "none" },
        { refundStatus: { $exists: false } },
        { refundStatus: "failed" },
      ],
    },
    {
      $set: {
        refundStatus: "processing",
        refundToken: token,
        refundAmount: amount,
        updatedAt: now,
      },
      $unset: { refundRequestId: "" },
    },
  );
  if (claimed.modifiedCount !== 1) {
    throw new PaymentError("A refund has already been requested for this payment.", 409);
  }

  const command = "cancel_refund_transaction";
  const refundAmount = formatAmount(amount);
  const hash = crypto
    .createHash("sha512")
    .update([key, command, payment.providerPaymentId, token, refundAmount, salt].join("|"), "utf8")
    .digest("hex");
  const remarks = (input.remarks ?? "Customer refund request")
    .replace(/[^A-Za-z0-9 _.,()-]/g, "")
    .slice(0, 120);
  let response: Record<string, unknown>;
  try {
    response = await postPayuCommand(
      new URLSearchParams({
        key,
        command,
        var1: payment.providerPaymentId,
        var2: token,
        var3: refundAmount,
        var9: JSON.stringify({ refundDetails: { remarks } }),
        hash,
      }),
    );
  } catch {
    await collections.payments.updateOne(
      { _id: payment._id, refundStatus: "processing", refundToken: token },
      { $set: { refundStatus: "pending", updatedAt: new Date() } },
    );
    throw new PaymentError(
      "PayU's refund response could not be confirmed. The request remains pending; verify it in the PayU dashboard before retrying.",
      502,
    );
  }
  if (response.status !== 1) {
    await collections.payments.updateOne(
      { _id: payment._id, refundStatus: "processing", refundToken: token },
      { $set: { refundStatus: "failed", updatedAt: new Date() } },
    );
    throw new PaymentError("PayU rejected the refund request.", 502);
  }
  const requestId =
    typeof response.request_id === "string" || typeof response.request_id === "number"
      ? String(response.request_id).slice(0, 100)
      : undefined;
  await collections.payments.updateOne(
    { _id: payment._id, refundStatus: "processing", refundToken: token },
    {
      $set: {
        refundStatus: "pending",
        ...(requestId ? { refundRequestId: requestId } : {}),
        updatedAt: new Date(),
      },
    },
  );
  return { status: "pending", requestId };
}

export function parsePayuForm(raw: string): PayuFields {
  if (raw.length > MAX_FORM_BODY) throw new PaymentError("Payment response is too large.", 413);
  const params = new URLSearchParams(raw);
  const fields: PayuFields = {};
  for (const [key, value] of params) {
    if (/^[A-Za-z0-9_]{1,40}$/.test(key) && value.length <= 2048) {
      if (Object.hasOwn(fields, key)) {
        throw new PaymentError("Duplicate payment response field.", 400);
      }
      fields[key] = value;
    }
  }
  return fields;
}

async function readRequestBody(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_FORM_BODY) {
      await reader.cancel();
      throw new PaymentError("Payment response is too large.", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function handlePayuCallback(request: Request): Promise<Response> {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/x-www-form-urlencoded")) {
    return new Response("Unsupported callback format", { status: 415 });
  }
  let transactionId = "";
  try {
    const fields = parsePayuForm(await readRequestBody(request));
    transactionId = fields.txnid ?? "";
    await acceptPayuCallback(fields);
  } catch (error) {
    console.warn(
      "[payments] PayU callback rejected or unresolved:",
      error instanceof PaymentError ? error.message : "processing error",
    );
  }
  const target = transactionId
    ? `/subscribe?transactionId=${encodeURIComponent(transactionId)}`
    : "/subscribe";
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=${target}"><title>Payment update</title></head><body><script>location.replace(${JSON.stringify(target)})</script><p>Checking your payment… <a href="${target}">Continue</a></p></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function handlePayuWebhook(request: Request): Promise<Response> {
  let fields: PayuFields;
  try {
    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    if (contentType.includes("application/x-www-form-urlencoded")) {
      fields = parsePayuForm(await readRequestBody(request));
    } else if (contentType.includes("application/json")) {
      const body = JSON.parse(await readRequestBody(request)) as Record<string, unknown>;
      if (body && typeof body === "object" && String(body.action ?? "").toLowerCase() === "refund") {
        const status = await acceptPayuRefundWebhook(body);
        return Response.json({ ok: true, refundStatus: status }, { status: 200 });
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return Response.json({ error: "Invalid webhook payload." }, { status: 400 });
      }
      fields = Object.fromEntries(
        Object.entries(body)
          .filter((entry): entry is [string, string] => typeof entry[1] === "string")
          .map(([key, value]) => [key, value.slice(0, 2048)]),
      );
    } else {
      return Response.json({ error: "Unsupported webhook format." }, { status: 415 });
    }
    const status = await acceptPayuCallback(fields);
    return Response.json({ ok: true, status }, { status: 200 });
  } catch (error) {
    const statusCode = error instanceof PaymentError ? error.statusCode : 500;
    return Response.json(
      { error: statusCode === 500 ? "Payment reconciliation failed." : "Invalid payment notification." },
      { status: statusCode },
    );
  }
}

async function acceptPayuRefundWebhook(payload: Record<string, unknown>): Promise<string> {
  const { key } = credentials(false);
  const stringValue = (value: unknown) =>
    typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  const transactionId = stringValue(payload.merchantTxnId);
  const providerPaymentId = stringValue(payload.mihpayid);
  const token = stringValue(payload.token);
  const requestId = stringValue(payload.request_id);
  const amount = numericAmount(payload.amt);
  const status = stringValue(payload.status).toLowerCase();
  if (
    payload.key !== key ||
    stringValue(payload.action).toLowerCase() !== "refund" ||
    !transactionId ||
    !providerPaymentId ||
    !token ||
    !requestId ||
    amount === null ||
    (status !== "success" && status !== "failure")
  ) {
    throw new PaymentError("Invalid PayU refund notification.", 401);
  }
  await connect();
  const payment = await collections.payments.findOne({
    provider: "payu",
    transactionId,
    providerPaymentId,
    refundToken: token,
    refundStatus: { $in: ["processing", "pending", "refunded", "failed"] },
  });
  if (!payment || (payment.refundRequestId && payment.refundRequestId !== requestId)) {
    throw new PaymentError("Unmatched PayU refund notification.", 401);
  }
  if (
    typeof payment.refundAmount !== "number" ||
    Math.round(payment.refundAmount * 100) !== Math.round(amount * 100)
  ) {
    throw new PaymentError("PayU refund amount does not match the request.", 401);
  }
  const refundStatus = status === "success" ? "refunded" : "failed";
  if (payment.refundStatus === refundStatus) return refundStatus;
  if (payment.refundStatus !== "processing" && payment.refundStatus !== "pending") {
    throw new PaymentError("PayU refund status conflicts with the recorded result.", 401);
  }
  await collections.payments.updateOne(
    {
      _id: payment._id,
      refundToken: token,
      refundStatus: { $in: ["processing", "pending"] },
    },
    {
      $set: {
        refundStatus,
        refundRequestId: requestId,
        ...(status === "success" ? { refundedAt: new Date() } : {}),
        updatedAt: new Date(),
      },
    },
  );
  return refundStatus;
}

export async function paymentStatusForUser(
  userId: string,
  transactionId: string,
): Promise<{ status: PayuStatus; planId?: string; verified: boolean }> {
  if (!ObjectId.isValid(userId)) throw new PaymentError("Sign in to check payment status.", 401);
  const payment = await collections.payments.findOne({
    provider: "payu",
    transactionId,
    userId: new ObjectId(userId),
  });
  if (!payment) throw new PaymentError("Payment not found.", 404);
  const storedStatus = String(payment.status);
  let status: PayuStatus = storedStatus as PayuStatus;
  if (storedStatus === "pending" || storedStatus === "processing") {
    status = await reconcilePayuPayment(transactionId, true);
  }
  const latest = await collections.payments.findOne({
    provider: "payu",
    transactionId,
    userId: new ObjectId(userId),
  });
  return {
    status,
    planId: payment.planId,
    verified: Boolean(latest?.verifiedAt),
  };
}

export async function checkPendingPayuPaymentForUser(
  userId: string,
  transactionId: string,
): Promise<PayuStatus> {
  if (!ObjectId.isValid(userId)) throw new PaymentError("Sign in to check payment status.", 401);
  if (!/^[A-Za-z0-9_-]{8,25}$/.test(transactionId)) {
    throw new PaymentError("Invalid transaction ID.");
  }
  await connect();
  const payment = await collections.payments.findOne({
    provider: "payu",
    transactionId,
    userId: new ObjectId(userId),
  });
  if (!payment) throw new PaymentError("Payment not found.", 404);
  return reconcilePayuPayment(transactionId, false);
}

export async function reconcileCashfreeMandate(userId: string): Promise<string> {
  if (!ObjectId.isValid(userId)) throw new PaymentError("Invalid user ID.");
  await connect();
  const user = await collections.users.findOne({ _id: new ObjectId(userId) });
  if (!user) throw new PaymentError("User not found.", 404);
  const subscription = user.subscription as
    | { id?: string; cfId?: string; provider?: string }
    | undefined;
  if (subscription?.provider === "payu") {
    throw new PaymentError("This account's current subscription is managed by PayU.", 409);
  }
  const subscriptionId = subscription?.id ?? subscription?.cfId;
  if (!subscriptionId) throw new PaymentError("No Cashfree mandate is recorded for this user.", 404);
  const { reconcileSubscription } = await import("@/lib/cashfree");
  return reconcileSubscription(subscriptionId);
}

export async function adminPaymentRows(filter: {
  provider?: string;
  status?: string;
}): Promise<Record<string, unknown>[]> {
  await connect();
  const query: Record<string, unknown> = {};
  if (filter.provider === "payu") {
    query.provider = "payu";
  } else if (filter.provider === "cashfree") {
    query.$or = [{ provider: "cashfree" }, { provider: { $exists: false } }];
  }
  if (filter.status === "refunded") {
    query.refundStatus = "refunded";
  } else if (filter.status === "pending") {
    query.status = { $in: ["pending", "processing"] };
  } else if (filter.status === "failed") {
    query.status = { $in: ["failed", "cancelled"] };
  } else if (filter.status === "success") {
    query.status = filter.status;
  }
  const rows = await collections.payments
    .find(query)
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();
  const entries: Record<string, unknown>[] = rows.map((row) => ({
    provider: row.provider ?? "cashfree",
    transactionId: row.transactionId ?? String(row._id),
    providerPaymentId: row.providerPaymentId ?? "",
    userId: String(row.userId ?? ""),
    planId: row.planId ?? "",
    amount: row.amount ?? 0,
    currency: row.currency ?? "INR",
    status: row.status ?? "unknown",
    paymentMethod: row.paymentMethod ?? "",
    verified: Boolean(row.verifiedAt),
    refundStatus: row.refundStatus ?? "none",
    createdAt: row.createdAt,
  }));

  const existingCashfreeIds = new Set(
    rows.filter((row) => row.provider !== "payu").map((row) => String(row.transactionId ?? "")),
  );
  const legacyUsers = await collections.users
    .find({
      $or: [
        { "subscription.id": { $exists: true, $ne: null } },
        { "subscription.cfId": { $exists: true, $ne: null } },
        { "subscription.legacyCashfree.id": { $exists: true, $ne: null } },
      ],
    })
    .project({
      email: 1,
      name: 1,
      plan: 1,
      subscription: 1,
      planSince: 1,
      createdAt: 1,
    })
    .sort({ "subscription.updatedAt": -1 })
    .limit(200)
    .toArray();
  const usersById = new Map(
    legacyUsers.map((user) => [String(user._id), `${String(user.name ?? "")} (${String(user.email ?? "")})`]),
  );
  for (const user of legacyUsers) {
    const currentSubscription = user.subscription as Record<string, unknown>;
    const subscription = (currentSubscription.legacyCashfree &&
      typeof currentSubscription.legacyCashfree === "object"
      ? currentSubscription.legacyCashfree
      : currentSubscription) as Record<string, unknown>;
    if (currentSubscription.provider === "payu" && !currentSubscription.legacyCashfree) continue;
    const planId = String(subscription.planId ?? user.plan ?? "");
    const plan = PLANS.find((item) => item.id === planId);
    const rawStatus = String(subscription.status ?? "unknown").toLowerCase();
    const status = rawStatus === "active"
      ? "success"
      : ["created", "initiating", "initialized", "pending", "bank_approval_pending"].includes(rawStatus)
        ? "pending"
        : ["cancelled", "completed", "expired"].includes(rawStatus)
          ? "cancelled"
          : "failed";
    const transactionId = String(subscription.id ?? subscription.cfId ?? "");
    if (existingCashfreeIds.has(transactionId)) continue;
    if (filter.status && filter.status !== status) continue;
    if (filter.provider && filter.provider !== "cashfree") continue;
    entries.push({
      provider: "cashfree",
      transactionId,
      providerPaymentId: String(subscription.cfId ?? ""),
      userId: String(user._id),
      customer: `${String(user.name ?? "")} (${String(user.email ?? "")})`,
      planId,
      amount: plan?.amount ?? 0,
      currency: "INR",
      status,
      paymentMethod: "Cashfree mandate",
      verified: status === "success",
      refundStatus: "not available",
      createdAt: subscription.updatedAt ?? user.planSince ?? user.createdAt,
      legacy: true,
      reconcilable: currentSubscription.provider !== "payu",
    });
  }
  const paymentUserIds = rows
    .map((row) => row.userId)
    .filter((userId): userId is ObjectId => userId instanceof ObjectId);
  const paymentUsers = paymentUserIds.length
    ? await collections.users
        .find({ _id: { $in: paymentUserIds } })
        .project({ email: 1, name: 1 })
        .toArray()
    : [];
  for (const user of paymentUsers) {
    usersById.set(String(user._id), `${String(user.name ?? "")} (${String(user.email ?? "")})`);
  }
  const sortedEntries: Record<string, unknown>[] = entries
    .map((entry) => ({
      ...entry,
      customer: entry.customer ?? usersById.get(String(entry.userId)) ?? "—",
    }));
  return sortedEntries
    .sort((a, b) => new Date(String(b.createdAt ?? 0)).getTime() - new Date(String(a.createdAt ?? 0)).getTime())
    .slice(0, 300);
}
