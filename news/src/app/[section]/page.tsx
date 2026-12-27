import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import JsonLd from "@/components/JsonLd";
import NewspaperLoader from "@/components/loaders/NewspaperLoader";
import SectionListing from "@/components/SectionListing";
import { Offline } from "@/components/States";
import { getSavedSlugs, getSectionBundle, getSectionTree } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { canonical, pageMeta } from "@/lib/seo";
import { qualifyingArticleCount } from "@/lib/seoQuality";
import { listWebStories } from "@/lib/webStories";
import Link from "next/link";

type Props = {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ section: slug }, query] = await Promise.all([params, searchParams]);
  const tree = await getSectionTree();
  const section = tree?.find((item) => item.slug === slug);
  if (!section) return {};
  const page = Math.max(1, parseInt(query.page ?? "1", 10) || 1);
  const qualityCount = await qualifyingArticleCount({ section: slug });
  return pageMeta({
    title: section.seoTitle ?? section.name,
    description:
      section.seoDescription ?? section.blurb ?? `Latest ${section.name} news and analysis.`,
    path: `/${section.slug}${page > 1 ? `?page=${page}` : ""}`,
    noindex: qualityCount < 5,
  });
}

async function SectionContent({ params, searchParams }: Props) {
  const [{ section: slug }, { page: raw }] = await Promise.all([params, searchParams]);
  const page = Math.max(1, parseInt(raw ?? "1", 10) || 1);
  const [tree, bundle, user, stories] = await Promise.all([
    getSectionTree(),
    getSectionBundle({ sectionSlug: slug, page }),
    getSessionUser(),
    listWebStories({ publicOnly: true, desk: slug, page: 1, limit: 6, sort: "featured" }),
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
      {stories.stories.length > 0 && (
        <section className="container home-web-stories" aria-label={`Web Stories from ${section.name}`}>
          <div className="section-head">
            <h2>Web Stories from {section.name}</h2>
            <Link href="/web-stories" className="more">All Web Stories →</Link>
          </div>
          <div className="web-story-grid story-horizontal">
            {stories.stories.map((story) => (
              <Link key={story.id} href={`/web-stories/${story.slug}/view`} className="home-web-story-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={story.posters.portrait}
                  alt={story.title}
                  width="1080"
                  height="1920"
                  loading="lazy"
                />
                <span><small>{story.deskSlug}</small><strong>{story.title}</strong></span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function SectionPage(props: Props) {
  return (
    <Suspense fallback={<NewspaperLoader size="md" message="Loading news desk..." />}>
      <SectionContent {...props} />
    </Suspense>
  );
}
