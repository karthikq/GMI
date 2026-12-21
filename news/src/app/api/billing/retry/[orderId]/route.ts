import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createBillingInvoiceNumber } from "@/lib/billing";
import { inclusiveGst } from "@/lib/billingMath";
import { collections, connect } from "@/lib/db";
import { createCashfreeOrder } from "@/lib/cashfree";
import { PLANS } from "@/lib/plans";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to retry this payment." }, { status: 401 });
  }
  const { orderId: reference } = await params;
  if (!reference || reference.length > 160) {
    return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  }

  await connect();
  const userId = new ObjectId(user.id);
  const original = await collections.payments.findOne({
    provider: "cashfree",
    userId,
    $or: [
      { cashfreeOrderId: reference },
      { invoiceNumber: reference },
      { transactionId: reference },
    ],
  });
  if (!original) {
    return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  }
  if (!["failed", "error", "cancelled", "canceled"].includes(String(original.status ?? "").toLowerCase())) {
    return NextResponse.json({ error: "Only failed payments can be retried." }, { status: 409 });
  }
  const planId = original.planTier ?? original.planId;
  const plan = PLANS.find((item) => item.id === planId && item.amount > 0);
  const amount = typeof original.totalAmount === "number" ? original.totalAmount : original.amount;
  if (!plan || typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "This payment cannot be retried." }, { status: 409 });
  }

  const retryGroupId = original.retryGroupId ?? original._id;
  const lockTarget = await collections.payments.findOne({
    _id: retryGroupId,
    provider: "cashfree",
    userId,
  });
  if (!lockTarget) {
    return NextResponse.json({ error: "This payment cannot be retried." }, { status: 409 });
  }
  const paidAttempts = await collections.payments.countDocuments({
    provider: "cashfree",
    userId,
    retryGroupId,
    verified: true,
    status: { $in: ["paid", "success", "completed"] },
  });
  if (paidAttempts) {
    return NextResponse.json({ error: "A retry for this payment has already succeeded." }, { status: 409 });
  }
  const attempts = await collections.payments.countDocuments({
    provider: "cashfree",
    userId,
    retryGroupId,
  });
  if (attempts >= 3) {
    return NextResponse.json({ error: "The retry limit for this payment has been reached." }, { status: 429 });
  }
  const now = new Date();
  const activeRetry = await collections.payments.countDocuments({
    provider: "cashfree",
    userId,
    retryGroupId,
    status: { $in: ["pending", "created", "processing", "initiated"] },
    createdAt: { $gte: new Date(now.getTime() - 30 * 60 * 1000) },
  });
  if (activeRetry) {
    return NextResponse.json({ error: "A checkout for this payment is already in progress." }, { status: 409 });
  }
  const lock = await collections.payments.updateOne(
    {
      _id: lockTarget._id,
      status: lockTarget.status,
      $or: [
        { retryLockExpiresAt: { $exists: false } },
        { retryLockExpiresAt: { $lt: now } },
      ],
    },
    { $set: { retryLockExpiresAt: new Date(now.getTime() + 60_000) } },
  );
  if (lock.modifiedCount !== 1) {
    return NextResponse.json({ error: "This payment is already being retried." }, { status: 409 });
  }

  const retryOrderId = `gmi_${Date.now().toString(36)}_${randomBytes(8).toString("hex")}`;
  const invoiceNumber = createBillingInvoiceNumber(retryOrderId);
  const tax = inclusiveGst(amount);
  let retryPaymentId: ObjectId | undefined;
  try {
    const created = await collections.payments.insertOne({
      provider: "cashfree",
      transactionId: retryOrderId,
      cashfreeOrderId: retryOrderId,
      invoiceNumber,
      userId,
      planId: plan.id,
      planTier: plan.id,
      amount,
      baseAmount: tax.baseAmount,
      cgstAmount: tax.cgstAmount,
      sgstAmount: tax.sgstAmount,
      totalAmount: amount,
      currency: "INR",
      status: "pending",
      verified: false,
      retryOf: original._id,
      retryGroupId,
      createdAt: now,
      updatedAt: now,
    });
    retryPaymentId = created.insertedId;

    const checkout = await createCashfreeOrder({
      userId: user.id,
      orderId: retryOrderId,
      invoiceNumber,
      planId: plan.id,
      amount,
      retryOf: original.invoiceNumber ?? original.transactionId ?? String(original._id),
    });
    await collections.payments.updateOne(
      { _id: original._id },
      { $set: { retryRequestedAt: now, updatedAt: now }, $unset: { retryLockExpiresAt: "" } },
    );
    if (!original._id.equals(lockTarget._id)) {
      await collections.payments.updateOne({ _id: lockTarget._id }, { $unset: { retryLockExpiresAt: "" } });
    }
    return NextResponse.json(
      {
        orderId: retryOrderId,
        invoiceNumber,
        paymentSessionId: checkout.paymentSessionId,
        mode: checkout.mode,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (retryPaymentId) {
      await collections.payments.updateOne(
        { _id: retryPaymentId },
        { $set: { status: "failed", updatedAt: new Date() } },
      );
    }
    await collections.payments.updateOne(
      { _id: lockTarget._id },
      { $unset: { retryLockExpiresAt: "" } },
    );
    console.error("[billing-retry] Cashfree checkout could not be started.", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Payment retry could not be started." },
      { status: 502, headers: { "cache-control": "private, no-store" } },
    );
  }
}
