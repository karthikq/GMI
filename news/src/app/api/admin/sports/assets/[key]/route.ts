import { collections, connect } from "@/lib/db";
import { isResponse, requireAdmin } from "@/lib/notifications/http";
import { SPORTS_SUBSECTIONS } from "@/lib/sports/sections";

const ASSET_KEYS = new Set(
  SPORTS_SUBSECTIONS.flatMap(({ slug }) => [`card-${slug}`, `hero-${slug}`]),
);
const MAX_IMAGE_BYTES = 1_500_000;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  const { key } = await params;
  if (!ASSET_KEYS.has(key)) {
    return Response.json({ error: "Unknown sports image slot." }, { status: 404 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Choose a valid WebP image to upload." }, { status: 400 });
  }
  const file = form.get("image");
  if (!(file instanceof File) || file.type !== "image/webp" || file.size > MAX_IMAGE_BYTES) {
    return Response.json(
      { error: "Upload a WebP image no larger than 1.5 MB." },
      { status: 400 },
    );
  }
  const content = Buffer.from(await file.arrayBuffer());
  if (
    content.length < 12 ||
    content.toString("ascii", 0, 4) !== "RIFF" ||
    content.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return Response.json({ error: "The uploaded file is not a valid WebP image." }, { status: 400 });
  }

  try {
    await connect();
    await collections.sportsAssets.updateOne(
      { _id: key },
      {
        $set: {
          contentType: "image/webp",
          content,
          updatedAt: new Date(),
          uploadedBy: admin.id,
        },
      },
      { upsert: true },
    );
    return Response.json({ url: `/api/sports/assets/${key}?v=${Date.now()}` });
  } catch (error) {
    console.error("[sports-assets] image upload failed:", error);
    return Response.json({ error: "The sports background could not be saved." }, { status: 500 });
  }
}
