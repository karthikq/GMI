import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { marketDetail } from "@/lib/marketData";
import { instrumentBySlug, instrumentBySymbol } from "@/lib/markets";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const url = new URL(request.url);
  const symbol = url.searchParams.get("symbol")?.trim().toUpperCase();
  const includeTriggered = url.searchParams.get("includeTriggered") !== "false";
  await connect();
  const query: Record<string, unknown> = { userId: new ObjectId(user.id) };
  if (symbol) query.symbol = symbol;
  if (!includeTriggered) query.status = "active";
  const docs = await collections.marketAlerts.find(query).sort({ createdAt: -1 }).limit(25).toArray();
  const alerts = docs.map((doc) => ({
    id: String(doc._id),
    slug: doc.slug,
    symbol: doc.symbol,
    direction: doc.condition ?? doc.direction,
    price: doc.targetPrice ?? doc.price,
    lastPrice: doc.lastEvaluatedPrice ?? doc.lastPrice ?? null,
    triggered: doc.status === "triggered" || Boolean(doc.triggeredAt),
    status: doc.status ?? (doc.triggeredAt ? "triggered" : "active"),
    repeat: doc.repeat ?? false,
    channels: doc.channels ?? { inApp: true, push: true, email: false },
    createdAt: doc.createdAt.toISOString(),
  }));
  return NextResponse.json({
    alerts,
    activeCount: alerts.filter((alert) => alert.status === "active").length,
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const body = await request.json().catch(() => null) as {
    slug?: string;
    symbol?: string;
    condition?: string;
    targetPrice?: number;
    repeat?: boolean;
    channels?: { inApp?: boolean; push?: boolean; email?: boolean };
  } | null;
  const value = String(body?.slug ?? body?.symbol ?? "");
  const inst = instrumentBySlug(value) ?? instrumentBySymbol(value);
  const condition = body?.condition;
  const targetPrice = Number(body?.targetPrice);
  if (!inst || !["above", "below", "crosses"].includes(condition ?? "") ||
      !Number.isFinite(targetPrice) || targetPrice <= 0) {
    return NextResponse.json({ error: "Invalid alert." }, { status: 400 });
  }
  await connect();
  const userId = new ObjectId(user.id);
  const activeCount = await collections.marketAlerts.countDocuments({ userId, status: "active" });
  if (activeCount >= 25) {
    return NextResponse.json({ error: "You can keep up to 25 active alerts." }, { status: 409 });
  }
  const detail = await marketDetail(inst.slug, "1D");
  const now = new Date();
  const result = await collections.marketAlerts.insertOne({
    userId,
    slug: inst.slug,
    symbol: inst.symbol,
    direction: condition as "above" | "below" | "crosses",
    condition: condition as "above" | "below" | "crosses",
    price: targetPrice,
    targetPrice,
    repeat: body?.repeat === true,
    cooldownMinutes: 60,
    channels: {
      inApp: body?.channels?.inApp !== false,
      push: body?.channels?.push !== false,
      email: body?.channels?.email === true,
    },
    status: "active",
    lastEvaluatedPrice: detail?.price,
    createdAt: now,
    updatedAt: now,
  } as never);
  return NextResponse.json({ ok: true, id: String(result.insertedId) }, { status: 201 });
}
