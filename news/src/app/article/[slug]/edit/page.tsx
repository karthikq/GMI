import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import ArticleForm from "@/components/ArticleForm";
import { PageSkeleton } from "@/components/States";
import { getEditableArticle, getLocationOptions, getSectionTree, getSeries } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { listRegisteredAuthors } from "@/lib/queries";
import { canNotify } from "@/lib/notifications/permissions";
import { isEditorial } from "@/lib/roles";

export const metadata: Metadata = { title: "Edit story", robots: { index: false } };

type Props = { params: Promise<{ slug: string }> };

async function EditContent({ params }: Props) {
  const { slug } = await params;
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!isEditorial(user.role)) notFound();
  // Only the author gets a result here; anyone else sees the not-found page.
  const [article, sections, seriesList, locationOptions] = await Promise.all([
    getEditableArticle(slug, user.id),
    getSectionTree(),
    getSeries(),
    getLocationOptions(),
  ]);
  if (!article) notFound();
  return (
    <ArticleForm
      studio
      sections={sections ?? []}
      initial={article}
      seriesList={seriesList ?? []}
      locationOptions={locationOptions ?? undefined}
      notifyPerms={{
        desk: canNotify(user.role, "sendDesk"),
        global: canNotify(user.role, "sendGlobal"),
        breaking: canNotify(user.role, "sendBreaking"),
      }}
      canPublish={user.role === "admin" && Boolean(article.publishedAt)}
      me={{ id: user.id, name: user.name || user.email || "Newsroom user", role: user.role }}
      registeredAuthors={await listRegisteredAuthors().catch(() => [])}
    />
  );
}

export default function EditArticlePage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditContent params={params} />
    </Suspense>
  );
}
