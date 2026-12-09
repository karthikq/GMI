"use server";

import { ObjectId } from "mongodb";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { instrumentBySlug, planAtLeast } from "@/lib/markets";

export type MarketFormState = { ok: boolean; message: string } | null;

export async function toggleWatchlist(slug: string): Promise<{ watching?: boolean; error?: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "signin" };
  if (!instrumentBySlug(slug)) return { error: "unknown" };
  await connect();
  const filter = { userId: new ObjectId(user.id), slug };
  const existing = await collections.marketWatchlist.findOne(filter, { projection: { _id: 1 } });
  if (existing) {
    await collections.marketWatchlist.deleteOne(filter);
    revalidatePath(`/markets/${slug}`);
    return { watching: false };
  }
  await collections.marketWatchlist.insertOne({ ...filter, createdAt: new Date() });
  revalidatePath(`/markets/${slug}`);
  return { watching: true };
}

// Price alerts are a Premium entitlement — enforced here, server-side.
export async function setMarketAlert(_prev: MarketFormState, formData: FormData): Promise<MarketFormState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Sign in to set price alerts." };
  if (!planAtLeast(user.plan, "premium"))
    return { ok: false, message: "Price alerts need a Premium plan or above." };
  const slug = String(formData.get("slug") ?? "");
  const inst = instrumentBySlug(slug);
  if (!inst) return { ok: false, message: "Unknown instrument." };
  const direction = formData.get("direction") === "below" ? "below" : "above";
  const price = Number(formData.get("price"));
  if (!Number.isFinite(price) || price <= 0) return { ok: false, message: "Enter a valid price." };
  await connect();
  const userId = new ObjectId(user.id);
  const active = await collections.marketAlerts.countDocuments({
    userId,
    triggeredAt: { $exists: false },
  });
  if (active >= 25) return { ok: false, message: "You can keep up to 25 active alerts." };
  const dup = await collections.marketAlerts.findOne({
    userId,
    slug,
    direction,
    price,
    triggeredAt: { $exists: false },
  });
  if (dup) return { ok: false, message: "That alert already exists." };
  await collections.marketAlerts.insertOne({
    userId,
    slug,
    symbol: inst.symbol,
    direction,
    price,
    createdAt: new Date(),
  });
  revalidatePath(`/markets/${slug}`);
  return {
    ok: true,
    message: `Alert set — it fires when ${inst.name} ${direction === "above" ? "rises above" : "falls below"} ${price}.`,
  };
}

export async function deleteMarketAlert(id: string, slug: string): Promise<void> {
  const user = await getSessionUser();
  if (!user || !ObjectId.isValid(id)) return;
  await connect();
  await collections.marketAlerts.deleteOne({ _id: new ObjectId(id), userId: new ObjectId(user.id) });
  revalidatePath(`/markets/${slug}`);
}
