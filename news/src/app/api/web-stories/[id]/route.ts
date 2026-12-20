import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { getWebStoryById, updateWebStory, validateStoryInput } from "@/lib/webStories";

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Props) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return Response.json({ error: "Sign in with a newsroom account." }, { status: 401 });
  }
  const { id } = await params;
  const story = await getWebStoryById(id);
  if (!story || (user.role === "journalist" && story.createdBy !== user.id)) {
    return Response.json({ error: "Story not found." }, { status: 404 });
  }
  return Response.json({ story }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request, { params }: Props) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return Response.json({ error: "Sign in with a newsroom account." }, { status: 401 });
  }
  const { id } = await params;
  const parsed = validateStoryInput(await request.json().catch(() => null));
  if (!parsed.story) return Response.json({ error: parsed.error }, { status: 400 });
  if (user.role === "journalist" && user.desks?.length && !user.desks.includes(parsed.story.deskSlug!)) {
    return Response.json({ error: "You can only file stories under your assigned desks." }, { status: 403 });
  }
  try {
    const result = await updateWebStory(id, parsed.story, {
      id: user.id,
      name: user.name || user.email || "Newsroom user",
      role: user.role,
    });
    if (!result) return Response.json({ error: "Story not found or you can't edit it." }, { status: 404 });
    if (result.error) return Response.json({ error: result.error }, { status: 422 });
    const story = result.story;
    if (!story) return Response.json({ error: "Story could not be saved." }, { status: 500 });
    if (story.status === "published") {
      revalidatePath(`/web-stories/${story.slug}`);
      revalidatePath("/web-stories");
      revalidatePath("/web-stories-sitemap.xml");
      revalidatePath("/sitemap.xml");
    }
    return Response.json({ story }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      return Response.json({ error: "That story URL is already in use." }, { status: 409 });
    }
    console.error("[web-stories] update failed:", error);
    return Response.json({ error: "Story could not be saved." }, { status: 500 });
  }
}
