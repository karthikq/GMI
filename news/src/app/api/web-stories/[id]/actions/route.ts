import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { enqueueJob } from "@/lib/notifications/engine";
import { getWebStoryById, transitionWebStory, validateWebStory } from "@/lib/webStories";

type Props = { params: Promise<{ id: string }> };
const ACTIONS = new Set(["submit", "approve", "reject", "publish", "unpublish", "delete", "duplicate"]);

export async function POST(request: Request, { params }: Props) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return Response.json({ error: "Sign in with a newsroom account." }, { status: 401 });
  }
  const { id } = await params;
  const body = await request.json().catch(() => null) as { action?: string; comment?: string } | null;
  if (!body || !ACTIONS.has(body.action || "")) {
    return Response.json({ error: "Choose a valid story action." }, { status: 400 });
  }
  if (body.action === "publish") {
    const story = await getWebStoryById(id);
    if (!story) return Response.json({ error: "Story not found." }, { status: 404 });
    if (story.status !== "published") {
      const validation = await validateWebStory(story);
      const { collections, connect } = await import("@/lib/db");
      await connect();
      const savedValidation = await collections.webStories.updateOne(
        { _id: story._id, modifiedAt: story.modifiedAt, title: story.title, slides: story.slides },
        { $set: { ampValidation: { ...validation, checkedAt: new Date() } } },
      );
      if (savedValidation.matchedCount !== 1) {
        return Response.json({ error: "The story changed during validation; validate it again." }, { status: 409 });
      }
      if (validation.status !== "valid") {
        return Response.json({ error: "AMP validation failed; publishing is blocked.", validation }, { status: 422 });
      }
    }
  }
  const result = await transitionWebStory(
    id,
    body.action as Parameters<typeof transitionWebStory>[1],
    { id: user.id, name: user.name || user.email || "Newsroom user", role: user.role },
    body.comment,
  );
  if (result.error) return Response.json({ error: result.error }, { status: 403 });
  if (body.action === "publish" && result.story?.status === "published" && !result.story.followNotifiedAt) {
    const queued = await enqueueJob({
      kind: "web-story-notify",
      idempotencyKey: `web-story-followers:${result.story.id}`,
      runAt: new Date(),
      payload: { slug: result.story.slug, webStoryId: result.story.id },
    });
    if ("error" in queued) {
      console.error("[web-stories] Follower notifications could not be queued:", queued.error);
      return Response.json(
        { error: "The story is published, but follower notifications could not be queued. Retry publishing to try again." },
        { status: 503 },
      );
    }
  }
  if (body.action === "publish" || body.action === "unpublish" || body.action === "delete") {
    revalidatePath("/web-stories");
    revalidatePath("/web-stories-sitemap.xml");
    revalidatePath("/sitemap.xml");
    if (result.story) revalidatePath(`/web-stories/${result.story.slug}`);
  }
  return Response.json({ ok: true, story: result.story ?? null }, { headers: { "Cache-Control": "private, no-store" } });
}
