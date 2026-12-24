import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleImage } from "@/components/ArticleCard";
import JsonLd from "@/components/JsonLd";
import { getTopicPage, type Article } from "@/lib/api";
import { stripByPrefix } from "@/lib/byline";
import { canonical, pageMeta, topicSlug } from "@/lib/seo";
import TopicFilterBar from "./TopicFilterBar";
import styles from "./TopicPage.module.css";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string; sort?: string }>;
};

const pageNumber = (raw?: string) => Math.max(1, Number.parseInt(raw ?? "1", 10) || 1);
const sortMode = (raw?: string): "latest" | "most-read" =>
  raw === "most-read" ? "most-read" : "latest";

function formatTopicName(slug: string) {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function properCaseAuthor(author: string) {
  return stripByPrefix(author)
    .split(/(\s+)/)
    .map((part) => {
      if (!part.trim()) return part;
      return part
        .split(/([-'])/)
        .map((word) => {
          if (!word || word === "-" || word === "'") return word;
          if (word.length <= 3 && word === word.toUpperCase()) return word;
          return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        })
        .join("");
    })
    .join("");
}

function topicHref(name: string) {
  return `/topic/${topicSlug(name)}`;
}

function StoryTags({ tags }: { tags: string[] }) {
  return (
    <div className={styles.storyTags}>
      {tags.map((tag) => (
        <Link key={tag} href={topicHref(tag)} className={styles.storyTag}>
          {tag}
        </Link>
      ))}
    </div>
  );
}

function LeadStory({ article, topicSlug: activeTopicSlug }: { article: Article; topicSlug: string }) {
  const tags = [...new Set([...(article.tags ?? []), ...(article.topics ?? [])])]
    .filter((tag) => topicSlug(tag) !== activeTopicSlug)
    .slice(0, 2);

  return (
    <article className={styles.leadStory}>
      <Link
        href={`/article/${article.slug}`}
        className={styles.leadImageLink}
        aria-label={`Read: ${article.seoTitle ?? article.title}`}
      >
        {article.image && !article.imageIsPlaceholder ? (
          <ArticleImage
            article={article}
            className={styles.leadImage}
            alt={article.imageAlt ?? article.seoTitle ?? article.title}
            sizes="(max-width: 640px) 100vw, 40vw"
          />
        ) : (
          <span className={styles.imageFallback}>
            <span className={styles.fallbackMark}>GMI</span>
            {article.sectionName}
          </span>
        )}
      </Link>
      <div className={styles.leadCopy}>
        <p className={styles.storyKicker}>
          {article.sectionName}
          {article.updatedAt ? " · Updated" : ""}
        </p>
        <h2 className={styles.storyTitle}>
          <Link href={`/article/${article.slug}`}>{article.seoTitle ?? article.title}</Link>
        </h2>
        {article.dek && <p className={styles.storyDeck}>{article.dek}</p>}
        <p className={styles.byline}>
          By {properCaseAuthor(article.author)} · {formatDate(article.publishedAt)} ·{" "}
          {article.readMinutes} min read
        </p>
        {tags.length > 0 && <StoryTags tags={tags} />}
      </div>
    </article>
  );
}

function StandardStory({ article }: { article: Article }) {
  return (
    <article className={styles.standardCard}>
      <Link
        href={`/article/${article.slug}`}
        className={styles.cardImageLink}
        aria-label={`Read: ${article.seoTitle ?? article.title}`}
      >
        {article.image && !article.imageIsPlaceholder ? (
          <ArticleImage
            article={article}
            className={styles.leadImage}
            alt={article.imageAlt ?? article.seoTitle ?? article.title}
          />
        ) : (
          <span className={styles.imageFallback}>
            <span className={styles.fallbackMark}>GMI</span>
            {article.sectionName}
          </span>
        )}
      </Link>
      <p className={styles.storyKicker}>{article.sectionName}</p>
      <h2 className={styles.cardTitle}>
        <Link href={`/article/${article.slug}`}>{article.seoTitle ?? article.title}</Link>
      </h2>
      {article.dek && <p className={styles.cardDeck}>{article.dek}</p>}
      <p className={styles.byline}>
        By {properCaseAuthor(article.author)} · {formatDate(article.publishedAt)} ·{" "}
        {article.readMinutes} min read
      </p>
    </article>
  );
}

const desks = [
  {
    name: "Technology",
    href: "/technology",
    description: "Software, chips and the digital world.",
  },
  { name: "Markets", href: "/markets", description: "Indices, commodities and the day's numbers." },
  { name: "Business", href: "/business", description: "Companies, capital and the people moving them." },
];

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = pageNumber(query.page);
  const sort = sortMode(query.sort);
  const topic = await getTopicPage(slug, page, sort);
  if (!topic) notFound();

  const displayName = formatTopicName(slug);
  const queryParts = new URLSearchParams();
  if (page > 1) queryParts.set("page", String(page));
  if (sort !== "latest") queryParts.set("sort", sort);
  const queryString = queryParts.size ? `?${queryParts.toString()}` : "";

  return pageMeta({
    title: `${displayName} news`,
    description: `Latest Good Morning Indian reporting and analysis on ${displayName}.`,
    path: `/topic/${slug}${queryString}`,
    noindex: topic.total < 3,
  });
}

export default async function TopicPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = pageNumber(query.page);
  const sort = sortMode(query.sort);
  const topic = await getTopicPage(slug, page, sort);
  if (!topic) notFound();

  const displayName = formatTopicName(slug);
  const topicPath = `/topic/${slug}`;
  const queryParts = new URLSearchParams();
  if (page > 1) queryParts.set("page", String(page));
  if (sort !== "latest") queryParts.set("sort", sort);
  const topicUrl = canonical(`${topicPath}${queryParts.size ? `?${queryParts.toString()}` : ""}`);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `${displayName} news`,
        url: topicUrl,
        isPartOf: { "@type": "WebSite", url: canonical("/") },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: canonical("/") },
          { "@type": "ListItem", position: 2, name: "Topics", item: canonical("/archive") },
          { "@type": "ListItem", position: 3, name: displayName, item: topicUrl },
        ],
      },
    ],
  };

  const leadMode = topic.total <= 5 && page === 1;
  const leadArticles = leadMode
    ? topic.total <= 2
      ? topic.articles
      : topic.articles.slice(0, 1)
    : [];
  const gridArticles = leadMode
    ? topic.total <= 2
      ? []
      : topic.articles.slice(1)
    : topic.articles;

  return (
    <div className={styles.page}>
      <JsonLd data={jsonLd} />
      <header className={styles.topicHeader}>
        <div className={styles.topicIntro}>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link href="/archive">Topics</Link>
            <span aria-hidden="true">/</span>
            <span className={styles.breadcrumbCurrent} aria-current="page">
              {displayName.toUpperCase()}
            </span>
          </nav>
          <p className={styles.kicker}>Topic</p>
          <h1 className={styles.topicTitle}>{displayName}</h1>
          <p className={styles.topicSubtitle}>
            Latest reporting and analysis tagged {displayName}.
          </p>
        </div>
        <TopicFilterBar
          slug={slug}
          storyCount={topic.total}
          updatedDate={formatDate(topic.updatedAt)}
          currentSort={sort}
          relatedTags={topic.relatedTopics}
        />
      </header>

      <div className={styles.bodyGrid}>
        <main className={styles.mainColumn}>
          <section
            className={`${styles.storyGrid}${topic.total <= 2 && page === 1 ? ` ${styles.leadOnly}` : ""}`}
            aria-label={`${displayName} articles`}
          >
            {leadArticles.map((article) => (
              <LeadStory key={article.slug} article={article} topicSlug={slug} />
            ))}
            {gridArticles.map((article) => (
              <StandardStory key={article.slug} article={article} />
            ))}
          </section>

          {topic.total <= 2 && page === 1 && (
            <section className={styles.exploreSection} aria-labelledby="explore-desks-title">
              <h2 id="explore-desks-title" className={styles.exploreTitle}>
                Explore more desks
              </h2>
              <div className={styles.exploreGrid}>
                {desks.map((desk) => (
                  <article key={desk.href} className={styles.deskCard}>
                    <h3 className={styles.deskTitle}>{desk.name}</h3>
                    <p className={styles.deskDescription}>{desk.description}</p>
                    <Link className={styles.deskLink} href={desk.href}>
                      View desk →
                    </Link>
                  </article>
                ))}
              </div>
            </section>
          )}

          {topic.pages > 1 && (
            <nav className={styles.pager} aria-label="Topic pagination">
              {page > 1 ? (
                <Link
                  href={`${topicPath}?${new URLSearchParams({
                    ...(sort !== "latest" ? { sort } : {}),
                    page: String(page - 1),
                  }).toString()}`}
                  className={styles.pagerLink}
                >
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              <span className={styles.pagerInfo}>
                Page {page} of {topic.pages}
              </span>
              {page < topic.pages ? (
                <Link
                  href={`${topicPath}?${new URLSearchParams({
                    ...(sort !== "latest" ? { sort } : {}),
                    page: String(page + 1),
                  }).toString()}`}
                  className={styles.pagerLink}
                >
                  Older →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </main>

        <aside className={styles.sidebar} aria-label="Related topic information">
          <section>
            <h2 className={styles.sideHeading}>Related topics</h2>
            <ul className={styles.relatedList}>
              <li className={`${styles.relatedItem} ${styles.activeTopic}`}>
                <span className={styles.relatedLink}>
                  <span className={styles.topicDot} aria-hidden="true" />
                  {displayName}
                </span>
                <span className={styles.relatedCount}>{topic.total}</span>
              </li>
              {topic.relatedTopics.map((related) => (
                <li key={related.name} className={styles.relatedItem}>
                  <Link className={styles.relatedLink} href={topicHref(related.name)}>
                    {related.name}
                  </Link>
                  <span className={styles.relatedCount}>{related.count}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className={styles.alertsCard}>
            <h2 className={styles.alertsTitle}>Topic Alerts</h2>
            <p className={styles.alertsCopy}>
              Receive {displayName} updates in The Morning Briefing.
            </p>
            <a className={styles.subscribeButton} href="#subscribe">
              Subscribe
            </a>
          </section>
        </aside>
      </div>
    </div>
  );
}
