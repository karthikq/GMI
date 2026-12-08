import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import JsonLd from "@/components/JsonLd";
import type { DiscoveryResult } from "@/lib/queries";
import { DISCOVERY_PAGES, type DiscoveryKind } from "@/lib/taxonomy";
import { canonical } from "@/lib/seo";

// Shared body for the non-desk discovery destinations — the same card grid
// and pager the section pages use, fed by article-type/engagement filters.
export default function DiscoveryListing({
  kind,
  result,
  page,
}: {
  kind: DiscoveryKind;
  result: DiscoveryResult;
  page: number;
}) {
  const meta = DISCOVERY_PAGES[kind];
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: meta.title,
        description: meta.description,
        url: canonical(`/${meta.slug}`),
        isPartOf: { "@type": "WebSite", url: canonical("/") },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: canonical("/") },
          { "@type": "ListItem", position: 2, name: meta.title, item: canonical(`/${meta.slug}`) },
        ],
      },
    ],
  };

  return (
    <section className="discovery">
      <JsonLd data={jsonLd} />
      <header className="page-head">
        <p className="kicker">Explore</p>
        <h1>{meta.title}</h1>
        <p>{meta.description}</p>
      </header>

      {result.articles.length === 0 ? (
        <p className="side-note">
          Nothing here yet — stories filed under this category will appear automatically.
        </p>
      ) : (
        <div className="card-grid">
          {result.articles.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      )}

      {result.pages > 1 && (
        <nav className="pager" aria-label="Pagination">
          <p className="srch-pager-note">
            Showing {(page - 1) * 24 + 1}–{Math.min(result.total, page * 24)} of {result.total}{" "}
            stories
          </p>
          <div className="srch-pager-links">
            {page > 1 && (
              <Link href={`/${meta.slug}?page=${page - 1}`} className="tag">
                ← Previous
              </Link>
            )}
            {Array.from({ length: result.pages }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === result.pages || Math.abs(p - page) <= 2)
              .map((p, index, ordered) => (
                <span key={p} className="srch-pager-item">
                  {index > 0 && ordered[index - 1] < p - 1 && (
                    <span className="srch-pager-gap">…</span>
                  )}
                  {p === page ? (
                    <span className="tag solid" aria-current="page">
                      {p}
                    </span>
                  ) : (
                    <Link href={`/${meta.slug}?page=${p}`} className="tag">
                      {p}
                    </Link>
                  )}
                </span>
              ))}
            {page < result.pages && (
              <Link href={`/${meta.slug}?page=${page + 1}`} className="tag">
                Next →
              </Link>
            )}
          </div>
        </nav>
      )}
    </section>
  );
}
