import { getSessionUser } from "@/lib/auth";
import { renderAmpStory, validateStoryPreviewInput, type WebStory } from "@/lib/webStories";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return new Response("Sign in with a newsroom account.", { status: 401 });
  }

  const parsed = validateStoryPreviewInput(await request.json().catch(() => null));
  if (!parsed.story) {
    return Response.json({ error: parsed.error ?? "Story preview could not be prepared." }, { status: 400 });
  }

  const input = parsed.story;
  const now = new Date();
  const story: WebStory = {
    id: crypto.randomUUID(),
    title: input.title ?? "Untitled Web Story",
    slug: input.slug ?? "web-story-preview",
    description: input.description ?? "Web Story preview",
    authorId: user.id,
    authorName: user.name || user.email || "Newsroom user",
    deskId: input.deskId ?? "preview",
    deskSlug: input.deskSlug ?? "preview",
    ...(input.subsectionId ? { subsectionId: input.subsectionId } : {}),
    tags: input.tags ?? [],
    language: input.language ?? "en",
    relatedArticleIds: input.relatedArticleIds ?? [],
    posters: input.posters ?? { portrait: "/logo.png", square: "/logo.png", landscape: "/logo.png" },
    publisherLogo: input.publisherLogo ?? "/logo.png",
    slides: input.slides ?? [],
    ...(input.templateSnapshot ? { templateSnapshot: input.templateSnapshot } : {}),
    seo: input.seo ?? { title: input.title ?? "Untitled Web Story", description: input.description ?? "" },
    status: "draft",
    featured: input.featured ?? false,
    modifiedAt: now,
    createdAt: now,
    createdBy: user.id,
    reviewComments: [],
    ampValidation: { status: "not-run", errors: [] },
    analytics: { views: 0, slideViews: 0, completions: 0, relatedArticleClicks: 0, slidesViewed: 0 },
  };

  return new Response(renderAmpStory(story, { preview: true }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
