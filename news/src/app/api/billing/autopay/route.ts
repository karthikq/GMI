import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { setCashfreeAutoPay } from "@/lib/cashfree";

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to manage Auto-Pay." }, { status: 401 });
  }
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
    typeof body.autoPayEnabled !== "boolean"
  ) {
    return NextResponse.json({ error: "Choose whether to enable Auto-Pay." }, { status: 400 });
  }
  try {
    const result = await setCashfreeAutoPay(user.id, body.autoPayEnabled);
    const nextRenewalDate =
      result.nextScheduleDate && Number.isFinite(result.nextScheduleDate.getTime())
        ? result.nextScheduleDate.toISOString()
        : undefined;
    return NextResponse.json(
      {
        autoPayEnabled: body.autoPayEnabled,
        status: result.status,
        ...(nextRenewalDate ? { nextRenewalDate } : {}),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    console.error("[billing-autopay] Could not update Cashfree Auto-Pay.", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Auto-Pay could not be updated." },
      { status: 502, headers: { "cache-control": "private, no-store" } },
    );
  }
}
