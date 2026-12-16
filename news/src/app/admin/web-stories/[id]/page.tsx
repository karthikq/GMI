import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import WebStoryEditor from "@/components/admin/WebStoryEditor";
import { getSectionTree } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getWebStoryById } from "@/lib/webStories";

export const metadata: Metadata = { title: "Edit Web Story", robots: { index: false } };
type Props = { params: Promise<{ id: string }> };

export default async function EditWebStoryPage({ params }: Props) {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!["admin", "editor", "journalist"].includes(user.role)) notFound();
  const { id } = await params;
  const [story, desks] = await Promise.all([getWebStoryById(id), getSectionTree()]);
  if (!story || (user.role === "journalist" && story.createdBy !== user.id)) notFound();
  if (user.role === "journalist" && !["draft", "rejected"].includes(story.status)) notFound();
  const initial = {
    title: story.title, slug: story.slug, description: story.description, deskId: story.deskId,
    deskSlug: story.deskSlug, subsectionId: story.subsectionId, tags: story.tags, language: story.language,
    relatedArticleIds: story.relatedArticleIds, posters: story.posters, publisherLogo: story.publisherLogo,
    slides: story.slides, seo: story.seo, featured: story.featured, status: story.status,
    modifiedAt: story.modifiedAt,
  };
  return <main className="story-editor-page">
    <WebStoryEditor initial={initial} storyId={String(story._id)} desks={desks ?? []} role={user.role} />
  </main>;
}
