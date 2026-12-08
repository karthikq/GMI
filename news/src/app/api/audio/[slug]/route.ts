import { err } from "@/lib/notifications/http";
import { getViewer, viewerCan } from "@/lib/access";
import { isEditorial } from "@/lib/roles";
import { audioStatus, audioStreamToken } from "@/lib/audio/service";

// GET /api/audio/[slug] — the player's manifest. Returns status plus a
// short-lived signed stream URL when the narration is ready. Access needs
// the article-audio entitlement (Premium Plus); editorial staff preview any
// state so they can verify regeneration.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const viewer = await getViewer();
  const entitled = viewerCan(viewer, "article-audio") || isEditorial(viewer.user?.role);
  if (!entitled) return err("Article audio needs a Premium Plus subscription.", 403);

  const status = await audioStatus(slug);
  if (status.status === "none") return err("No audio exists for this story.", 404);
  if (status.status !== "ready") {
    return Response.json({ status: status.status });
  }
  const { token, expiresAt } = audioStreamToken(slug);
  return Response.json({
    status: "ready",
    stale: status.stale ?? false,
    ...(status.durationSec ? { durationSec: status.durationSec } : {}),
    url: `/api/audio/${encodeURIComponent(slug)}/stream?e=${expiresAt}&t=${token}`,
  });
}
