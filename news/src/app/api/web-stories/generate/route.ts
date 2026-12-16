import { getSessionUser } from "@/lib/auth";
import { generateWebStoryOutline } from "@/lib/ai";
import { collections, connect } from "@/lib/db";
import { getDiscoveryStory } from "@/lib/discovery";
import { storySlug } from "@/lib/webStories";

function sourceText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || !["admin", "editor", "journalist"].includes(user.role)) {
    return Response.json({ error: "Sign in with a newsroom account." }, { status: 401 });
  }
  const input = await request.json().catch(() => null) as { articleSlug?: string; discoveryId?: string } | null;
  if (input?.discoveryId && /^[a-f\d]{24}$/i.test(input.discoveryId)) {
    try {
      const { story } = await getDiscoveryStory(input.discoveryId, {
        id: user.id, name: user.name, role: user.role,
      });
      if (!story) return Response.json({ error: "The discovery story was not found." }, { status: 404 });
      const summary = sourceText(story.summary);
      const paragraphs = summary.split(/(?<=[.!?])\s+/).filter((part) => part.length >= 20).slice(0, 40);
      const result = await buildNarrative({
        title: sourceText(story.title),
        description: summary,
        sourceSlug: "",
        sourceImage: story.imageUsageStatus === "cleared" ? story.imageUrl ?? "" : "",
        sourceImageAlt: story.imageAltText ?? story.title,
        sourceImageAttribution: story.imageCredit ?? story.imageSource ?? story.sourceName,
        deskSlug: story.desk,
        deskId: "",
        paragraphs,
        user,
        sourceName: story.sourceName,
      });
      return Response.json({ ...result, sourceUrl: story.url });
    } catch (error) {
      console.error("[web-stories] discovery story generation failed:", error);
      return Response.json({ error: "The discovery story could not be loaded." }, { status: 502 });
    }
  }
  const slug = input?.articleSlug?.trim().toLowerCase() || "";
  if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug)) {
    return Response.json({ error: "Choose a published article to generate from." }, { status: 400 });
  }
  try {
    await connect();
    const article = await collections.articles.findOne({ slug });
    const isPublic = article?.status === "published" && new Date(article.publishedAt ?? 0) <= new Date();
    const ownsArticle = article && [article.createdBy, article.authorId].some((id) => String(id ?? "") === user.id);
    if (!article || (!isPublic && !ownsArticle && user.role === "journalist")) {
      return Response.json({ error: "The source article is unavailable to your account." }, { status: 404 });
    }
    const paragraphs = [
      sourceText(article.lead),
      ...(Array.isArray(article.body) ? article.body.map(sourceText) : []),
    ].filter((paragraph) => paragraph.length >= 25).slice(0, 40);
    let deskId = String(article.sectionId ?? "");
    if (!deskId && article.section) {
      const desk = await collections.sections.findOne({ slug: article.section, parent: { $exists: false } });
      deskId = desk?._id ? String(desk._id) : "";
    }
    return Response.json(await buildNarrative({
      title: sourceText(article.title),
      description: sourceText(article.dek),
      sourceSlug: article.slug,
      sourceImage: article.image ?? "",
      sourceImageAlt: article.imageAlt ?? article.title,
      sourceImageAttribution: article.imageCredit ?? "",
      deskSlug: article.section ?? "",
      deskId,
      paragraphs,
      user,
      sourceName: "Good Morning Indian",
    }));
  } catch (error) {
    console.error("[web-stories] source article lookup failed:", error);
    return Response.json({ error: "The source article could not be loaded." }, { status: 500 });
  }
}

async function buildNarrative(input: {
  title: string;
  description: string;
  sourceSlug: string;
  sourceImage: string;
  sourceImageAlt: string;
  sourceImageAttribution: string;
  deskSlug: string;
  deskId: string;
  paragraphs: string[];
  user: { id: string; name: string; role: string };
  sourceName: string;
}) {
  const { title, description, sourceSlug, sourceImage, deskSlug, paragraphs, user } = input;
  let notice = "";
  let output: { title: string; text: string }[] = [];
  const sentences = paragraphs.join("\n").split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter((part) => part.length >= 20).slice(0, 120);
  if (sentences.length >= 5) {
    try {
      const { slides } = await generateWebStoryOutline({ title, dek: description, paragraphs }, user);
      output = slides.map((indexes: number[], index: number) => ({
        title: index === 0 ? title : `Verified detail ${index}`,
        text: indexes.map((sentenceIndex) => sentences[sentenceIndex]).join(" "),
      }));
    } catch (error) {
      console.error("[web-stories] OpenRouter outline unavailable:", error);
      notice = "OpenRouter is unavailable. A source-only outline was created for manual editing.";
    }
  } else {
    notice = "The source excerpt is brief; add verified facts manually before submitting.";
  }
  if (!output.length) {
    output = [
      { title, text: description || title },
      ...sentences.slice(0, 8).map((text, index) => ({ title: `Source detail ${index + 1}`, text })),
    ];
  }
  while (output.length < 5) {
    output.push({ title: "Supporting context", text: "Add a verified supporting detail from the source." });
  }
  return {
    title,
    slug: storySlug(title),
    description: description.slice(0, 300),
    sourceSlug,
    sourceImage,
    sourceImageAlt: input.sourceImageAlt,
    sourceImageAttribution: input.sourceImageAttribution,
    deskSlug,
    deskId: input.deskId,
    slides: output.slice(0, 10),
    notice,
  };
}
