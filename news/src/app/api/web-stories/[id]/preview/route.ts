import { getSessionUser } from "@/lib/auth";
import { getWebStoryById, renderAmpStory } from "@/lib/webStories";

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Props) {
  const requestUrl = new URL(_request.url);
  const requestedRevision = requestUrl.searchParams.get("revision");
  if (requestedRevision !== null && !/^\d+$/.test(requestedRevision)) {
    return new Response("Invalid preview revision.", {
      status: 400,
      headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } });
  }
  const { id } = await params;
  const story = await getWebStoryById(id);
  if (!story || (user.role === "journalist" && story.createdBy !== user.id)) {
    return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } });
  }
  if (requestedRevision !== null && Number(requestedRevision) !== story.modifiedAt.getTime()) {
    return new Response("This story changed after the preview was requested. Save again and reopen Preview.", {
      status: 409,
      headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }
  const debug = process.env.NODE_ENV !== "production" && requestUrl.searchParams.get("debug") === "1";
  return new Response(renderAmpStory(story, { preview: true, debug }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
