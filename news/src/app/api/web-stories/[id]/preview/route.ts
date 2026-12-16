import { getSessionUser } from "@/lib/auth";
import { getWebStoryById, renderAmpStory } from "@/lib/webStories";

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Props) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } });
  }
  const { id } = await params;
  const story = await getWebStoryById(id);
  if (!story || (user.role === "journalist" && story.createdBy !== user.id)) {
    return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } });
  }
  return new Response(renderAmpStory(story, { preview: true }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
