import { NextResponse, connection } from "next/server";
import { listArchiveCollections } from "@/lib/archives";
import { getViewer, viewerCan } from "@/lib/access";

// GET /api/archive/collections — curated + On This Day collections resolved
// to article cards. Premium-only collections only resolve for Premium Plus.
export async function GET() {
  // Entitled vs anonymous responses differ — this route is request-bound.
  await connection();
  try {
    const viewer = await getViewer();
    const collections = await listArchiveCollections(viewerCan(viewer, "premium-archives"));
    return NextResponse.json({ collections });
  } catch (error) {
    console.error("[news] archive collections failed:", error);
    return NextResponse.json({ error: "Collections unavailable." }, { status: 502 });
  }
}
