import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { marketDetail } from "@/lib/marketData";
import { instrumentBySlug, instrumentBySymbol } from "@/lib/markets";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  await connect();
  const userId = new ObjectId(user.id);
  const docs = await collections.marketWatchlist.find({ userId }).sort({ createdAt: -1 }).limit(50).toArray();
  const items = await Promise.all(docs.map(async (doc) => {
    const inst = instrumentBySlug(doc.slug);
    const detail = inst ? await marketDetail(inst.slug, "1D") : null;
    const activeAlertCount = await collections.marketAlerts.countDocuments({
      userId,
      slug: doc.slug,
      status: "active",
    });
    return {
      slug: doc.slug,
      symbol: inst?.symbol ?? doc.slug,
      displayName: inst?.name ?? doc.slug,
      exchange: inst?.exchange ?? "NSE",
      assetType: inst?.kind === "index" ? "INDEX" : inst?.kind === "commodity" ? "COMMODITY" : "EQUITY",
      currency: inst?.currency ?? "INR",
      price: detail?.price ?? null,
      change: detail?.delta ?? null,
      changePct: detail?.change ?? null,
      marketState: detail?.marketState ?? "closed",
      activeAlertCount,
      createdAt: doc.createdAt.toISOString(),
    };
  }));
  return NextResponse.json({ items });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const body = await request.json().catch(() => null) as { slug?: string; symbol?: string } | null;
  const value = String(body?.slug ?? body?.symbol ?? "").trim();
  const inst = instrumentBySlug(value) ?? instrumentBySymbol(value);
  if (!inst) return NextResponse.json({ error: "Unknown instrument." }, { status: 400 });
  const slug = inst.slug;
  await connect();
  const userId = new ObjectId(user.id);
  const count = await collections.marketWatchlist.countDocuments({ userId });
  if (count >= 50) return NextResponse.json({ error: "Watchlist is limited to 50 instruments." }, { status: 409 });
  await collections.marketWatchlist.updateOne(
    { userId, slug },
    { $setOnInsert: { userId, slug, createdAt: new Date() } },
    { upsert: true },
  );
  return NextResponse.json({ ok: true, watching: true });
}
