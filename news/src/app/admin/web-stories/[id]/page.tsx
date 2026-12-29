import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import StoryEditor from "@/components/admin/web-stories/StoryEditor";
import { getSectionTree } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getWebStoryById } from "@/lib/webStories";
import { safeDiscoveryReturnHref } from "@/lib/discoveryNavigation";

export const metadata: Metadata = { title: "Edit Web Story", robots: { index: false } };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string }>;
};

export default async function EditWebStoryPage({ params, searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!["admin", "editor", "journalist"].includes(user.role)) notFound();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [story, desks] = await Promise.all([getWebStoryById(id), getSectionTree()]);
  if (!story || (user.role === "journalist" && story.createdBy !== user.id)) notFound();
  if (user.role === "journalist" && !["draft", "rejected"].includes(story.status)) notFound();
  const initial = {
    title: story.title, slug: story.slug, description: story.description, deskId: story.deskId,
    deskSlug: story.deskSlug, subsectionId: story.subsectionId, tags: story.tags, language: story.language,
    relatedArticleIds: story.relatedArticleIds, posters: story.posters, publisherLogo: story.publisherLogo,
    slides: story.slides, templateSnapshot: story.templateSnapshot, seo: story.seo, featured: story.featured, status: story.status,
    modifiedAt: story.modifiedAt,
  };
  return <div className="story-editor-page">
    <StoryEditor initial={initial} storyId={String(story._id)} desks={desks ?? []} role={user.role}
      returnTo={safeDiscoveryReturnHref(query.returnTo)} />
  </div>;
}
