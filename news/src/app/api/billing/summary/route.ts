import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getBillingSummary } from "@/lib/billing";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to view billing history." }, { status: 401 });
  }
  const requestedYear = new URL(request.url).searchParams.get("year");
  const year = requestedYear ?? String(new Date().getFullYear());
  if (
    year !== "all" &&
    (!/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > 2100)
  ) {
    return NextResponse.json({ error: "Choose a valid billing year." }, { status: 400 });
  }
  try {
    const summary = await getBillingSummary(user.id, year);
    return NextResponse.json(summary, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    console.error("[billing-summary] Could not load billing data.", error);
    return NextResponse.json(
      { error: "Billing history is temporarily unavailable." },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
}
