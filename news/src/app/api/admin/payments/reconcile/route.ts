import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  PaymentError,
  reconcileCashfreeMandate,
  reconcilePayuPayment,
} from "@/lib/payu";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  try {
    if (body.provider === "cashfree" && typeof body.userId === "string") {
      return NextResponse.json({
        status: await reconcileCashfreeMandate(body.userId),
      });
    }
    if (typeof body.transactionId === "string") {
      return NextResponse.json({
        status: await reconcilePayuPayment(body.transactionId, true),
      });
    }
    return NextResponse.json({ error: "A valid payment reference is required." }, { status: 400 });
  } catch (error) {
    const status = error instanceof PaymentError ? error.statusCode : 502;
    return NextResponse.json(
      { error: error instanceof PaymentError ? error.message : "Payment reconciliation failed." },
      { status },
    );
  }
}
