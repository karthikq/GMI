import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import JsonLd from "@/components/JsonLd";
import SectionListing from "@/components/SectionListing";
import { Offline, PageSkeleton } from "@/components/States";
import { getSavedSlugs, getSectionBundle, getSectionTree } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { canonical } from "@/lib/seo";

type Props = {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section: slug } = await params;
  const tree = await getSectionTree();
  const section = tree?.find((item) => item.slug === slug);
  if (!section) return {};
  const title = section.seoTitle ?? section.name;
  const description =
    section.seoDescription ?? section.blurb ?? `Latest ${section.name} news and analysis.`;
  const url = canonical(`/${section.slug}`);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      siteName: "Good Morning Indian",
    },
  };
}

async function SectionContent({ params, searchParams }: Props) {
  const [{ section: slug }, { page: raw }] = await Promise.all([params, searchParams]);
  const page = Math.max(1, parseInt(raw ?? "1", 10) || 1);
  const [tree, bundle, user] = await Promise.all([
    getSectionTree(),
    getSectionBundle({ sectionSlug: slug, page }),
    getSessionUser(),
  ]);
  if (!tree) return <Offline />;
  const section = tree.find((item) => item.slug === slug);
  if (!section) notFound();
  if (!bundle) return <Offline />;
  const slugs = [
    ...bundle.blocks.flatMap((block) => block.articles.map((article) => article.slug)),
    ...(bundle.feed?.articles.map((article) => article.slug) ?? []),
  ];
  const saved = user ? await getSavedSlugs(user.id, slugs) : null;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: section.name,
        description: section.seoDescription ?? section.blurb,
        url: canonical(`/${section.slug}`),
        isPartOf: { "@type": "WebSite", url: canonical("/") },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: canonical("/") },
          {
            "@type": "ListItem",
            position: 2,
            name: section.name,
            item: canonical(`/${section.slug}`),
          },
        ],
      },
    ],
  };
  return (
    <>
      <JsonLd data={jsonLd} />
      <SectionListing
      section={section}
      items={section.children ?? []}
      bundle={bundle}
      page={page}
        signedIn={Boolean(user)}
        savedSlugs={new Set(saved ?? [])}
      />
    </>
  );
}

export default function SectionPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SectionContent {...props} />
    </Suspense>
  );
}
