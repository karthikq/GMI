import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Invalid alert." }, { status: 400 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (["above", "below", "crosses"].includes(String(body.condition))) {
    set.condition = body.condition;
    set.direction = body.condition;
  }
  if (body.targetPrice != null) {
    const target = Number(body.targetPrice);
    if (!Number.isFinite(target) || target <= 0) {
      return NextResponse.json({ error: "Invalid target price." }, { status: 400 });
    }
    set.targetPrice = target;
    set.price = target;
  }
  if (typeof body.repeat === "boolean") set.repeat = body.repeat;
  if (body.channels && typeof body.channels === "object") {
    const channels = body.channels as Record<string, unknown>;
    set.channels = {
      inApp: channels.inApp !== false,
      push: channels.push !== false,
      email: channels.email === true,
    };
  }
  if (body.rearm === true) {
    set.status = "active";
    set.triggeredAt = null;
    set.triggeredPrice = null;
  }
  await connect();
  const result = await collections.marketAlerts.updateOne(
    { _id: new ObjectId(id), userId: new ObjectId(user.id) },
    { $set: set },
  );
  if (!result.matchedCount) return NextResponse.json({ error: "Alert not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Invalid alert." }, { status: 400 });
  await connect();
  const result = await collections.marketAlerts.deleteOne({
    _id: new ObjectId(id),
    userId: new ObjectId(user.id),
  });
  if (!result.deletedCount) return NextResponse.json({ error: "Alert not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
