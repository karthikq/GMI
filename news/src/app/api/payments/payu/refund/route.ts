import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { PaymentError, refundPayuPayment } from "@/lib/payu";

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
  const transactionId = typeof body.transactionId === "string" ? body.transactionId.trim() : "";
  const amount = body.amount === undefined ? undefined : Number(body.amount);
  const remarks = typeof body.remarks === "string" ? body.remarks.slice(0, 120) : undefined;
  if (!/^[A-Za-z0-9_-]{8,25}$/.test(transactionId)) {
    return NextResponse.json({ error: "A valid transaction ID is required." }, { status: 400 });
  }

  try {
    const result = await refundPayuPayment({ transactionId, amount, remarks });
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    const status = error instanceof PaymentError ? error.statusCode : 500;
    return NextResponse.json(
      { error: error instanceof PaymentError ? error.message : "Refund could not be requested." },
      { status },
    );
  }
}
