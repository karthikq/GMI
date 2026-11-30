import { NextResponse } from "next/server";
import { getPublicKey } from "@/lib/notifications/push";

export async function GET() {
  const publicKey = await getPublicKey();
  if (!publicKey) {
    return NextResponse.json({ error: "Push is not configured." }, { status: 503 });
  }
  return NextResponse.json({ publicKey });
}
