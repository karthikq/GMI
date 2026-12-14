import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { adminPaymentRows } from "@/lib/payu";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  try {
    const payments = await adminPaymentRows({
      provider: params.get("provider") ?? undefined,
      status: params.get("status") ?? undefined,
    });
    return NextResponse.json({ payments }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Payment history is unavailable." }, { status: 500 });
  }
}
