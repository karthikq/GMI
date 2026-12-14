import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { PaymentError } from "@/lib/payu";
import { initiatePayment } from "@/lib/paymentProviderService";
import { PLANS } from "@/lib/plans";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to subscribe." }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.planId !== "string") {
    return NextResponse.json({ error: "A subscription plan is required." }, { status: 400 });
  }
  if (body.phone !== undefined && (typeof body.phone !== "string" || body.phone.length > 32)) {
    return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }
  const plan = PLANS.find((item) => item.id === body.planId && item.amount > 0);
  if (!plan) {
    return NextResponse.json({ error: "A subscription plan is required." }, { status: 400 });
  }

  try {
    const checkout = await initiatePayment("payu", {
      userId: user.id,
      planId: plan.id,
      customer: {
        name: user.name,
        email: user.email,
        phone: typeof body.phone === "string" ? body.phone : user.phone,
      },
    });
    return NextResponse.json(checkout, {
      status: 201,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    const status = error instanceof PaymentError ? error.statusCode : 500;
    return NextResponse.json(
      {
        error: error instanceof PaymentError ? error.message : "Couldn't start this payment.",
        ...(error instanceof PaymentError && error.transactionId
          ? { transactionId: error.transactionId }
          : {}),
      },
      { status },
    );
  }
}
