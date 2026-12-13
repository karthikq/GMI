import { Suspense } from "react";
import { redirect } from "next/navigation";
import JsonLd from "@/components/JsonLd";
import LatestNews from "@/components/LatestNews";
import { Offline } from "@/components/States";
import { getDiscovery, getLatestPage, getSavedSlugs, getSections } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { canonical } from "@/lib/seo";
import { discoveryMetadata } from "@/components/DiscoveryRoute";

export const metadata = discoveryMetadata("latest");

type Props = {
  searchParams: Promise<{ desk?: string; page?: string }>;
};

function LatestSkeleton() {
  return (
    <div className="latest-skeleton" aria-busy="true" aria-label="Loading latest news">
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
  const [{ desk: requestedDesk, page: rawPage }, sections, user] = await Promise.all([
    searchParams,
    getSections(),
    getSessionUser(),
  ]);
  if (!sections) return <Offline />;

  const desk = sections.some((section) => section.slug === requestedDesk)
    ? requestedDesk
    : undefined;
  const requestedPage = Number.parseInt(rawPage ?? "1", 10);
  const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
  const [result, mostRead] = await Promise.all([
    getLatestPage({ desk, page }),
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
        savedSlugs={new Set(savedSlugs ?? [])}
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
