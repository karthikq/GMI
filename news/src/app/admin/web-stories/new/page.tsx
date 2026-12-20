import type { Metadata } from "next";
import { redirect } from "next/navigation";
import WebStoryEditor from "@/components/admin/WebStoryEditor";
import { getSectionTree } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { safeDiscoveryReturnHref } from "@/lib/discoveryNavigation";

export const metadata: Metadata = { title: "Create Web Story", robots: { index: false } };

export default async function NewWebStoryPage({
  searchParams,
}: {
  searchParams: Promise<{ article?: string; discovery?: string; returnTo?: string; desk?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!["admin", "editor", "journalist"].includes(user.role)) redirect("/admin");
  const params = await searchParams;
  return <main className="story-editor-page"><WebStoryEditor
    desks={await getSectionTree() ?? []}
    role={user.role}
    articleSlug={params.article}
    discoveryId={params.discovery}
    returnTo={safeDiscoveryReturnHref(params.returnTo)}
    initialDeskSlug={params.desk}
  /></main>;
}
