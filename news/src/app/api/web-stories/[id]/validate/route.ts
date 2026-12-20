import { getSessionUser } from "@/lib/auth";
import { getWebStoryById, validateWebStory } from "@/lib/webStories";
import { collections, connect } from "@/lib/db";

type Props = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Props) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return Response.json({ error: "Sign in with a newsroom account." }, { status: 401 });
  }
  const { id } = await params;
  const story = await getWebStoryById(id);
  if (!story || (user.role === "journalist" && story.createdBy !== user.id)) {
    return Response.json({ error: "Story not found." }, { status: 404 });
  }
  try {
    const result = await validateWebStory(story);
    await connect();
    const savedValidation = await collections.webStories.updateOne(
      { _id: story._id, modifiedAt: story.modifiedAt, title: story.title, slides: story.slides },
      { $set: { ampValidation: { ...result, checkedAt: new Date() } } },
    );
    if (savedValidation.matchedCount !== 1) {
      return Response.json({ error: "The story changed during validation; validate it again." }, { status: 409 });
    }
    return Response.json({ validation: result });
  } catch (error) {
    console.error("[web-stories] AMP validation failed to run:", error);
    return Response.json({ error: "AMP validator is unavailable. Publishing remains blocked." }, { status: 503 });
  }
}
