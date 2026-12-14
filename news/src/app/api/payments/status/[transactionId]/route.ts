import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { PaymentError, paymentStatusForUser } from "@/lib/payu";

export async function GET(
  _request: Request,
  context: { params: Promise<{ transactionId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { transactionId } = await context.params;
  try {
    const result = await paymentStatusForUser(user.id, transactionId);
    return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const status = error instanceof PaymentError ? error.statusCode : 500;
    return NextResponse.json(
      { error: error instanceof PaymentError ? error.message : "Payment status is unavailable." },
      { status },
    );
  }
}
