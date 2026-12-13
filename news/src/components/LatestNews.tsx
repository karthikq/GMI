import Image from "next/image";
import Link from "next/link";
import AdSlot from "@/components/AdSlot";
import SaveButton from "@/components/SaveButton";
import SubscribeForm from "@/components/SubscribeForm";
import type { Article, Section } from "@/lib/api";
import type { DiscoveryResult } from "@/lib/queries";
import type { CSSProperties } from "react";
import type { LayoutBlock } from "@/lib/layouts";
import ArticleLayoutRenderer from "@/components/editorial/ArticleLayoutRenderer";

const TIME_ZONE = "Asia/Kolkata";
const dateKeyFormat = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: TIME_ZONE,
});
const dateLabelFormat = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: TIME_ZONE,
});
const timeFormat = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: TIME_ZONE,
  timeZoneName: "short",
});

function dateKey(date: Date) {
  const parts = dateKeyFormat.formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

function groupedArticles(articles: Article[]) {
  const groups = new Map<string, Article[]>();
  for (const article of articles) {
    const key = dateKey(new Date(article.publishedAt));
    const group = groups.get(key);
    if (group) group.push(article);
    else groups.set(key, [article]);
  }
  return [...groups].map(([key, stories]) => ({ key, stories }));
}

function isOptimizableImage(url: string) {
  return (
    url.startsWith("/") ||
    url.startsWith("https://res.cloudinary.com/") ||
    url.startsWith("https://picsum.photos/") ||
    Boolean(process.env.NEWS_API_URL && url.startsWith(process.env.NEWS_API_URL))
  );
}

function ArticleRow({
  article,
  signedIn,
  saved,
  showAuthor,
}: {
  article: Article;
  signedIn: boolean;
  saved: boolean;
  showAuthor: boolean;
}) {
  const title = article.seoTitle ?? article.title;
  const href = `/article/${article.slug}`;
  const publishedAt = new Date(article.publishedAt);
  const premium =
    article.accessLevel === "premium" ||
    (article.premium && article.accessLevel !== "premium-plus");

  return (
    <article className="latest-row">
      <div className="latest-row-copy">
        <div className="latest-row-desk">
          <Link href={`/${article.section}`}>{article.sectionName}</Link>
          {article.articleType === "deep-dive" && <span>Deep-dive</span>}
          {premium && <span>Premium</span>}
          {article.accessLevel === "premium-plus" && <span>Premium Plus</span>}
          {article.earlyAccess && <span>Early access</span>}
        </div>
        <h2>
          <Link href={href}>{title}</Link>
        </h2>
        {article.dek && <p className="latest-row-dek">{article.dek}</p>}
        <div className="latest-row-meta">
          {showAuthor && <span className="latest-row-author">By {article.author}</span>}
          <time dateTime={article.publishedAt} title={publishedAt.toLocaleString("en-IN", { timeZone: TIME_ZONE })}>
            {timeFormat.format(publishedAt)}
          </time>
          <span>{article.ago}</span>
          <span>{article.readMinutes} min read</span>
          <SaveButton
            slug={article.slug}
            section={article.section}
            initialSaved={saved}
            signedIn={signedIn}
          />
        </div>
      </div>
      <Link href={href} className="latest-row-image" tabIndex={-1} aria-hidden="true">
        <Image
          src={article.image}
          alt={article.imageAlt ?? ""}
          fill
          sizes="(max-width: 600px) 88px, 120px"
          loading="lazy"
          unoptimized={!isOptimizableImage(article.image)}
        />
      </Link>
    </article>
  );
}

function pageHref(page: number, desk?: string) {
  const params = new URLSearchParams();
  if (desk) params.set("desk", desk);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/latest?${query}` : "/latest";
}

export default function LatestNews({
  sections,
  desk,
  result,
  mostRead,
  signedIn,
  savedSlugs,
  layoutBlock,
}: {
  sections: Section[];
  desk?: string;
  result: DiscoveryResult;
  mostRead: Article[] | null;
  signedIn: boolean;
  savedSlugs: Set<string>;
  layoutBlock?: LayoutBlock;
}) {
  const groups = groupedArticles(result.articles);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const todayKey = dateKey(today);
  const yesterdayKey = dateKey(yesterday);
  const minimumReached = result.articles.length >= (layoutBlock?.minArticleCount ?? 0);
  const ratioClass = layoutBlock?.imageAspectRatio
    ? `ratio-${layoutBlock.imageAspectRatio.replace("/", "-")}`
    : "";
  const blockStyle = layoutBlock?.descriptionLineClamp
    ? ({ "--ed-description-lines": layoutBlock.descriptionLineClamp } as CSSProperties)
    : undefined;
  const feedClasses = [
    "ed-block",
    "latest-feed",
    layoutBlock?.sectionBackground && `bg-${layoutBlock.sectionBackground}`,
    layoutBlock?.sectionSpacing && `space-${layoutBlock.sectionSpacing}`,
    layoutBlock?.deviceVisibility && `visible-${layoutBlock.deviceVisibility}`,
    ratioClass,
  ].filter(Boolean).join(" ");

  return (
    <section className="latest-page">
      <header className="latest-head">
        <p className="kicker">The News Desk</p>
        <h1>Latest News</h1>
        <p>Every story, as it happens — from across our newsroom.</p>
      </header>

      <nav className="latest-desk-nav" aria-label="Filter latest stories by desk">
        <Link href="/latest" className={!desk ? "active" : ""} aria-current={!desk ? "page" : undefined}>
          All desks
        </Link>
        {sections.map((section) => (
          <Link
            key={section.slug}
            href={pageHref(1, section.slug)}
            className={desk === section.slug ? "active" : ""}
            aria-current={desk === section.slug ? "page" : undefined}
          >
            {section.name}
          </Link>
        ))}
      </nav>

      <div className="latest-layout">
        <section
          className={feedClasses}
          aria-label="Latest published stories"
          style={blockStyle}
          data-description={layoutBlock?.showDescription === false ? "hidden" : "shown"}
          data-author={layoutBlock?.showAuthor === false ? "hidden" : "shown"}
          data-reading-time={layoutBlock?.showReadingTime === false ? "hidden" : "shown"}
        >
          <div className="latest-feed-heading">
            <h2>{desk ? sections.find((section) => section.slug === desk)?.name : "Top stories"}</h2>
            <span>{result.total.toLocaleString("en-IN")} {result.total === 1 ? "story" : "stories"}</span>
          </div>

          {!layoutBlock?.enabled && (
            <div className="latest-empty"><h2>Latest News is disabled</h2></div>
          )}
          {layoutBlock?.enabled !== false && result.articles.length > 0 && minimumReached ? (
            <>
              {groups.map(({ key, stories }) => (
                <section className="latest-day" key={key} aria-label={`Stories from ${key}`}>
                  <h3>
                    {key === todayKey
                      ? "Today"
                      : key === yesterdayKey
                        ? "Yesterday"
                        : dateLabelFormat.format(new Date(stories[0].publishedAt))}
                  </h3>
                  {layoutBlock?.layout && layoutBlock.layout !== "horizontal-feed" ? (
                    <ArticleLayoutRenderer layout={layoutBlock.layout} articles={stories}
                      signedIn={signedIn} savedSlugs={savedSlugs}
                      adaptiveFallback={layoutBlock.adaptiveFallback} />
                  ) : (
                    <div>
                      {stories.map((article) => (
                        <ArticleRow
                          key={article.slug}
                          article={article}
                          signedIn={signedIn}
                          saved={savedSlugs.has(article.slug)}
                          showAuthor={layoutBlock?.showAuthor === true}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ))}

              {result.pages > 1 && layoutBlock?.paginationEnabled !== false && (
                <nav className="latest-pagination" aria-label="Latest news pages">
                  <p>
                    Showing {(result.page - 1) * (layoutBlock?.pageSize ?? layoutBlock?.articleCount ?? 10) + 1}–
                    {Math.min(result.total, result.page * (layoutBlock?.pageSize ?? layoutBlock?.articleCount ?? 10))} of {result.total}
                  </p>
                  <div>
                    {result.page > 1 && (
                      <Link href={pageHref(result.page - 1, desk)}>← Previous</Link>
                    )}
                    <span aria-current="page">{result.page} / {result.pages}</span>
                    {result.page < result.pages && (
                      <Link href={pageHref(result.page + 1, desk)}>Next →</Link>
                    )}
                  </div>
                </nav>
              )}
            </>
          ) : layoutBlock?.enabled !== false ? (
            <div className="latest-empty">
              <h2>No stories to show</h2>
              <p>
                {desk
                  ? "There are no published stories in this desk yet."
                  : "Newly published stories will appear here as soon as they are filed."}
              </p>
              {desk && <Link href="/latest">Show stories from all desks</Link>}
            </div>
          ) : null}
        </section>

        <aside className="latest-sidebar" aria-label="More from Good Morning Indian">
          <AdSlot placement="desk-category" />
          <section className="latest-side-block latest-most-read">
            <h2>Most Read</h2>
            {mostRead ? (
              mostRead.length ? (
                <ol>
                  {mostRead.map((article, index) => (
                    <li key={article.slug}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <Link href={`/article/${article.slug}`}>{article.seoTitle ?? article.title}</Link>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="latest-side-note">Popular stories will appear here as readers catch up.</p>
              )
            ) : (
              <p className="latest-side-note" role="status">Most-read stories are temporarily unavailable.</p>
            )}
            <Link href="/most-read" className="latest-side-more">See all most-read stories →</Link>
          </section>

          <section className="latest-side-block latest-newsletter">
            <p className="kicker">The Morning Briefing</p>
            <h2>The day, before it starts.</h2>
            <p>Our essential stories, delivered to your inbox every weekday morning.</p>
            <SubscribeForm />
          </section>
          <AdSlot placement="article-sidebar" />
        </aside>
      </div>
    </section>
  );
}
