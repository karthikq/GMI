import { ObjectId } from "mongodb";
import { err } from "@/lib/notifications/http";
import { getViewer, viewerCan } from "@/lib/access";
import { collections, connect } from "@/lib/db";

// POST /api/audio/[slug]/progress — the player checkpoints playback so the
// dashboard can offer "continue listening" and "recently listened". Stored
// server-side per reader+slug; never exposed back to other users.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const viewer = await getViewer();
  if (!viewer.user) return err("Sign in to save your place.", 401);
  if (!viewerCan(viewer, "article-audio")) {
    return err("Article audio needs a Premium Plus subscription.", 403);
  }

  let body: { positionSec?: number; durationSec?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return err("Invalid progress payload.");
  }
  const positionSec = Math.max(0, Math.min(Number(body.positionSec) || 0, 24 * 3600));
  const durationSec = Math.max(0, Math.min(Number(body.durationSec) || 0, 24 * 3600));

  await connect();
  await collections.listens.updateOne(
    { userId: new ObjectId(viewer.user.id), slug },
    {
      $set: { positionSec, durationSec, listenedAt: new Date() },
      $setOnInsert: { userId: new ObjectId(viewer.user.id), slug },
    },
    { upsert: true },
  );
  return Response.json({ ok: true });
}
