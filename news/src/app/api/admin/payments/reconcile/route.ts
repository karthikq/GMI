import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { reconcileSubscription } from "@/lib/cashfree";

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
      const subscriptionId =
        typeof body.transactionId === "string" ? body.transactionId : body.userId;
      if (!subscriptionId) {
        return NextResponse.json({ error: "A valid payment reference is required." }, { status: 400 });
      }
      return NextResponse.json({
        status: await reconcileSubscription(subscriptionId),
      });
    }
    return NextResponse.json({ error: "A valid payment reference is required." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Payment reconciliation failed." },
      { status: 502 },
    );
  }
}
