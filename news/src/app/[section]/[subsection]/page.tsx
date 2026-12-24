import type { Metadata } from "next";
import { ObjectId } from "mongodb";
import { Suspense } from "react";
import NewspaperLoader from "@/components/loaders/NewspaperLoader";
import SubsectionPage from "@/components/SubsectionPage";
import { getSectionTree } from "@/lib/api";
import { pageMeta } from "@/lib/seo";
import { qualifyingArticleCount } from "@/lib/seoQuality";

type Props = {
  params: Promise<{ section: string; subsection: string }>;
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ section: sectionSlug, subsection: subsectionSlug }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const tree = await getSectionTree();
  const section = tree?.find((item) => item.slug === sectionSlug);
  const subsection = section?.children?.find((item) => item.slug === subsectionSlug);
  if (!section || !subsection) return {};
  const page = Math.max(1, parseInt(query.page ?? "1", 10) || 1);
  const qualityCount = await qualifyingArticleCount({
    section: sectionSlug,
    $or: [
      ...(subsection.id && ObjectId.isValid(subsection.id)
        ? [{ subsectionId: new ObjectId(subsection.id) }]
        : []),
      { subsection: subsectionSlug },
    ],
  });
  return pageMeta({
    title: subsection.seoTitle ?? `${subsection.name} — ${section.name}`,
    description:
      subsection.seoDescription ??
      subsection.blurb ??
      `Latest ${subsection.name} news and analysis.`,
    path: `/${section.slug}/${subsection.slug}${page > 1 ? `?page=${page}` : ""}`,
    noindex: qualityCount < 5,
  });
}

async function Content({ params, searchParams }: Props) {
  const [{ section, subsection }, { page: raw }] = await Promise.all([params, searchParams]);
  const page = Math.max(1, parseInt(raw ?? "1", 10) || 1);
  return <SubsectionPage sectionSlug={section} subsectionSlug={subsection} page={page} />;
}

export default function Page(props: Props) {
  return (
    <Suspense fallback={<NewspaperLoader size="md" message="Loading desk stories..." />}>
      <Content {...props} />
    </Suspense>
  );
}
