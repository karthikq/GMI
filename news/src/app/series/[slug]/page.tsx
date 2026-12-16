import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import ArticleCard from "@/components/ArticleCard";
import JsonLd from "@/components/JsonLd";
import { Offline, PageSkeleton } from "@/components/States";
import { getSeriesPage } from "@/lib/api";
import { canonical, pageMeta } from "@/lib/seo";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const result = await getSeriesPage(slug, page);
  if (!result?.series) return { title: "Series" };
  return pageMeta({
    title: result.series.name,
    description:
      result.series.description ?? `Every story in the ${result.series.name} series.`,
    path: `/series/${slug}${page > 1 ? `?page=${page}` : ""}`,
  });
}

async function SeriesContent({ params, searchParams }: Props) {
  const [{ slug }, { page: raw }] = await Promise.all([params, searchParams]);
  const page = Math.max(1, parseInt(raw ?? "1", 10) || 1);
  const result = await getSeriesPage(slug, page);
  if (!result) return <Offline />;
  if (!result.series) notFound();
  const { series } = result;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: series.name,
        description: series.description,
        url: canonical(`/series/${slug}`),
        isPartOf: { "@type": "WebSite", url: canonical("/") },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: canonical("/") },
          {
            "@type": "ListItem",
            position: 2,
            name: series.name,
            item: canonical(`/series/${slug}`),
          },
        ],
      },
    ],
  };

  return (
    <section className="discovery">
      <JsonLd data={jsonLd} />
      <header className="page-head">
        <p className="kicker">Series</p>
        <h1>{series.name}</h1>
        {series.description && <p>{series.description}</p>}
      </header>

      {result.articles.length === 0 ? (
        <p className="side-note">No stories filed under this series yet.</p>
      ) : (
        <div className="card-grid">
          {result.articles.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      )}

      {result.pages > 1 && (
        <nav className="pager" aria-label="Pagination">
          <div className="srch-pager-links">
            {page > 1 && (
              <Link href={`/series/${slug}?page=${page - 1}`} className="tag">
                ← Previous
              </Link>
            )}
            {page < result.pages && (
              <Link href={`/series/${slug}?page=${page + 1}`} className="tag">
                Next →
              </Link>
            )}
          </div>
        </nav>
      )}
    </section>
  );
}

export default function SeriesPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SeriesContent {...props} />
    </Suspense>
  );
}
