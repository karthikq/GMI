import { collections, connect } from "@/lib/db";
import { SPORTS_SUBSECTIONS } from "@/lib/sports/sections";

const ASSET_KEYS = new Set(
  SPORTS_SUBSECTIONS.flatMap(({ slug }) => [`card-${slug}`, `hero-${slug}`]),
);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  if (!ASSET_KEYS.has(key)) return new Response(null, { status: 404 });
  try {
    await connect();
    const asset = await collections.sportsAssets.findOne({ _id: key });
    if (!asset) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(asset.content), {
      headers: {
        "Content-Type": asset.contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[sports-assets] image query failed:", error);
    return new Response(null, { status: 503 });
  }
}
