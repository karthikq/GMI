import { getSessionUser } from "@/lib/auth";
import {
  createWebStory,
  listWebStories,
  validateStoryInput,
} from "@/lib/webStories";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return Response.json({ error: "Sign in with a newsroom account." }, { status: 401 });
  }
  const url = new URL(request.url);
  const result = await listWebStories({
    status: url.searchParams.get("status") as never,
    desk: url.searchParams.get("desk") || undefined,
    q: url.searchParams.get("q") || undefined,
    sort: ["newest", "oldest", "views"].includes(url.searchParams.get("sort") || "")
      ? url.searchParams.get("sort") as "newest" | "oldest" | "views" : "newest",
    page: Number(url.searchParams.get("page")) || 1,
    limit: Number(url.searchParams.get("limit")) || 10,
    ...(user.role === "journalist" ? { ownBy: user.id } : {}),
  });
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return Response.json({ error: "Sign in with a newsroom account." }, { status: 401 });
  }
  const parsed = validateStoryInput(await request.json().catch(() => null));
  if (!parsed.story) return Response.json({ error: parsed.error }, { status: 400 });
  if (user.role === "journalist" && user.desks?.length && !user.desks.includes(parsed.story.deskSlug!)) {
    return Response.json({ error: "You can only file stories under your assigned desks." }, { status: 403 });
  }
  try {
    const story = await createWebStory(parsed.story, { id: user.id, name: user.name || user.email || "Newsroom user" });
    return Response.json({ story }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return Response.json({ error: "That story URL is already in use." }, { status: 409 });
    }
    console.error("[web-stories] create failed:", error);
    return Response.json({ error: "Story could not be saved." }, { status: 500 });
  }
}
