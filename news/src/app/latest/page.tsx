import { Suspense } from "react";
import { redirect } from "next/navigation";
import JsonLd from "@/components/JsonLd";
import LatestNews from "@/components/LatestNews";
import NewspaperLoader from "@/components/loaders/NewspaperLoader";
import { Offline } from "@/components/States";
import { getDiscovery, getLatestPage, getPageLayout, getSavedSlugs, getSections } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { canonical } from "@/lib/seo";
import { createDiscoveryMetadata } from "@/components/DiscoveryRoute";
import { defaultPageConfig } from "@/lib/layouts";

export const generateMetadata = createDiscoveryMetadata("latest");

type Props = {
  searchParams: Promise<{ desk?: string; page?: string }>;
};

function LatestSkeleton() {
  return (
    <div className="latest-skeleton" aria-busy="true" aria-label="Loading latest news">
      <NewspaperLoader
        size="sm"
        message="Loading latest news"
        showMessage={false}
        className="latest-skeleton-indicator"
      />
      <div className="latest-skeleton-head" />
      <div className="latest-skeleton-filters" />
      <div className="latest-skeleton-layout">
        <div className="latest-skeleton-feed">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="latest-skeleton-row" key={index}>
              <div>
                <i />
                <i />
                <i />
              </div>
              <b />
            </div>
          ))}
        </div>
        <div className="latest-skeleton-side" />
      </div>
    </div>
  );
}

async function LatestContent({ searchParams }: Props) {
  const [{ desk: requestedDesk, page: rawPage }, sections, user, savedLayout] = await Promise.all([
    searchParams,
    getSections(),
    getSessionUser(),
    getPageLayout("latest"),
  ]);
  const layout = savedLayout ?? defaultPageConfig("latest");
  if (!sections) return <Offline />;

  const desk = sections.some((section) => section.slug === requestedDesk)
    ? requestedDesk
    : undefined;
  const requestedPage = Number.parseInt(rawPage ?? "1", 10);
  const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
  const feedBlock = layout.blocks.find((block) => block.enabled && block.source === "all");
  const pageSize = feedBlock?.pageSize ?? feedBlock?.articleCount ?? 10;
  const [result, mostRead] = await Promise.all([
    getLatestPage({ desk, page, pageSize }),
    getDiscovery("most-read", 1),
  ]);
  if (!result) return <Offline />;
  if (result.page !== page) {
    const params = new URLSearchParams();
    if (desk) params.set("desk", desk);
    if (result.page > 1) params.set("page", String(result.page));
    const query = params.toString();
    redirect(query ? `/latest?${query}` : "/latest");
  }

  const savedSlugs =
    user && result.articles.length
      ? await getSavedSlugs(user.id, result.articles.map((article) => article.slug))
      : [];
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: "Latest News",
        description: "The newest published stories across every desk.",
        url: canonical("/latest"),
        isPartOf: { "@type": "WebSite", url: canonical("/") },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: canonical("/") },
          { "@type": "ListItem", position: 2, name: "Latest News", item: canonical("/latest") },
        ],
      },
    ],
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <LatestNews
        sections={sections}
        desk={desk}
        result={result}
        mostRead={mostRead?.articles.slice(0, 5) ?? null}
        signedIn={Boolean(user)}
        newsletterEmail={user?.email}
        savedSlugs={new Set(savedSlugs ?? [])}
        layoutBlock={feedBlock}
      />
    </>
  );
}

export default function LatestPage(props: Props) {
  return (
    <Suspense fallback={<LatestSkeleton />}>
      <LatestContent {...props} />
    </Suspense>
  );
}
