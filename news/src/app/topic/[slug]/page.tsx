import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ArticleCard from "@/components/ArticleCard";
import JsonLd from "@/components/JsonLd";
import { getTopicPage } from "@/lib/api";
import { canonical, pageMeta } from "@/lib/seo";
import { qualifyingTopicArticleCount } from "@/lib/seoQuality";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
};

const pageNumber = (raw?: string) => Math.max(1, Number.parseInt(raw ?? "1", 10) || 1);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = pageNumber(query.page);
  const topic = await getTopicPage(slug, page);
  if (!topic) notFound();
  const pageSuffix = page > 1 ? `?page=${page}` : "";
  const qualityCount = await qualifyingTopicArticleCount(slug);
  return pageMeta({
    title: `${topic.name} news`,
    description: `Latest Good Morning Indian reporting and analysis on ${topic.name}.`,
    path: `/topic/${slug}${pageSuffix}`,
    noindex: qualityCount < 5,
  });
}

export default async function TopicPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = pageNumber(query.page);
  const topic = await getTopicPage(slug, page);
  if (!topic) notFound();

  const topicUrl = canonical(`/topic/${slug}${page > 1 ? `?page=${page}` : ""}`);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `${topic.name} news`,
        url: topicUrl,
        isPartOf: { "@type": "WebSite", url: canonical("/") },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: canonical("/") },
          { "@type": "ListItem", position: 2, name: topic.name, item: topicUrl },
        ],
      },
    ],
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <header className="interior single">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link> · <span aria-current="page">{topic.name}</span>
        </nav>
        <p className="kicker">Topic</p>
        <h1>{topic.name}</h1>
        <p className="dek">Latest reporting and analysis tagged {topic.name}.</p>
      </header>
      <section className="grid" aria-label={`${topic.name} articles`}>
        {topic.articles.map((article) => (
          <ArticleCard key={article.slug} article={article} />
        ))}
      </section>
      {topic.pages > 1 && (
        <nav className="pager" aria-label="Topic pagination">
          {page > 1 ? (
            <Link href={`/topic/${slug}?page=${page - 1}`} className="button outline">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="pager-info">
            Page {page} of {topic.pages}
          </span>
          {page < topic.pages ? (
            <Link href={`/topic/${slug}?page=${page + 1}`} className="button outline">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
