import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { instrumentBySlug, instrumentBySymbol } from "@/lib/markets";

export async function DELETE(_request: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { symbol } = await params;
  const value = decodeURIComponent(symbol);
  const inst = instrumentBySlug(value) ?? instrumentBySymbol(value);
  if (!inst) return NextResponse.json({ error: "Unknown instrument." }, { status: 400 });
  const slug = inst.slug;
  await connect();
  const result = await collections.marketWatchlist.deleteOne({
    userId: new ObjectId(user.id),
    slug,
  });
  return NextResponse.json({ ok: true, watching: false, removed: result.deletedCount > 0 });
}
