import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { checkPendingPayuPaymentForUser, PaymentError } from "@/lib/payu";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to check payment status." }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof body.transactionId !== "string"
  ) {
    return NextResponse.json({ error: "A transaction ID is required." }, { status: 400 });
  }

  try {
    const status = await checkPendingPayuPaymentForUser(user.id, body.transactionId);
    return NextResponse.json({ status }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const status = error instanceof PaymentError ? error.statusCode : 502;
    return NextResponse.json(
      { error: error instanceof PaymentError ? error.message : "Payment status is unavailable." },
      { status },
    );
  }
}
