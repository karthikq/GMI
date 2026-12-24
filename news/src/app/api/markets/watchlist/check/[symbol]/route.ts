import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { instrumentBySlug, instrumentBySymbol } from "@/lib/markets";

export async function GET(_request: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ watching: false });
  const { symbol } = await params;
  const value = decodeURIComponent(symbol);
  const inst = instrumentBySlug(value) ?? instrumentBySymbol(value);
  if (!inst) return NextResponse.json({ watching: false });
  const slug = inst.slug;
  await connect();
  const hit = await collections.marketWatchlist.findOne({
    userId: new ObjectId(user.id),
    slug,
  });
  return NextResponse.json({ watching: Boolean(hit) });
}
