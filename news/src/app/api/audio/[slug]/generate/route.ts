import { err } from "@/lib/notifications/http";
import { getSessionUser } from "@/lib/auth";
import { isEditorial } from "@/lib/roles";
import { getPremiumPlusFlags } from "@/lib/featureFlags";
import { requestAudio, rateLimitHit } from "@/lib/audio/service";

// POST /api/audio/[slug]/generate — editorial "generate/regenerate" button.
// Synthesis is expensive, so requests are rate-limited per editor and the
// work itself runs on the durable job queue, not in this request.
const GENERATE_LIMIT = 10; // requests per hour per editor
const HOUR_MS = 3_600_000;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const user = await getSessionUser();
  if (!user || !isEditorial(user.role)) return err("Editorial access required.", 403);

  const flags = await getPremiumPlusFlags();
  if (!flags["article-audio"]) return err("Article audio is disabled.");

  const throttle = await rateLimitHit(`audio-gen:${user.id}`, GENERATE_LIMIT, HOUR_MS);
  if (!throttle.allowed) {
    return err(`Too many audio requests — try again in ${throttle.retryAfterSec}s.`, 429);
  }

  let force = false;
  try {
    const body = (await request.json()) as { force?: boolean };
    force = Boolean(body.force);
  } catch {
    // Empty body is a normal generate request.
  }

  const result = await requestAudio(slug, { requestedBy: user.id, force });
  if ("error" in result) return err(result.error);
  return Response.json(result);
}
