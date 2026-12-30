import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { Fragment, Suspense } from "react";
import AdSlot from "@/components/AdSlot";
import ArticleAudioSlot from "@/components/ArticleAudioSlot";
import ArticleBodyBlock from "@/components/ArticleBodyBlock";
import ArticleCard, { ArticleImage } from "@/components/ArticleCard";
import EarlyAccessCountdown from "@/components/EarlyAccessCountdown";
import FollowButton from "@/components/FollowButton";
import JsonLd from "@/components/JsonLd";
import OwnerActions from "@/components/OwnerActions";
import ReadTracker from "@/components/ReadTracker";
import ReadingProgress from "@/components/ReadingProgress";
import SaveButton from "@/components/SaveButton";
import ShareButtons from "@/components/ShareButtons";
import ArticleComments from "@/components/ArticleComments";
import AvatarImg from "@/components/AvatarImg";
import { PageSkeleton } from "@/components/States";
import { getArticle } from "@/lib/api";
import { getViewer } from "@/lib/access";
import { getFollowStatuses } from "@/lib/follows";
import { resolveEditorialAuthors } from "@/lib/queries";
import { isBookmarked } from "@/lib/reading";
import { canonical, pageMeta, publisherJsonLd, topicSlug } from "@/lib/seo";
import { cleanPublicBio, stripByPrefix } from "@/lib/byline";
import { canUserComment } from "@/lib/commentPolicy";
import { plainTextWordCount } from "@/lib/seoQuality";
import { resolvePullQuote } from "@/lib/articleQuote";
import { listWebStories } from "@/lib/webStories";
import {
  ARTICLE_TYPE_LABELS,
  ARTICLE_TYPE_SCHEMA,
  DEFAULT_ARTICLE_TYPE,
  isArticleType,
  LABELLED_TYPES,
} from "@/lib/taxonomy";
import styles from "./ArticleByline.module.css";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ scheduled?: string; comment?: string }>;
};

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const data = await getArticle(slug);
  if (!data) return {};
  const { article } = data;
  const description = (
    article.seo?.description?.trim() ||
    article.dek?.trim() ||
    article.title
  ).replace(/\s+/g, " ").slice(0, 160);
  const meta = pageMeta({
    title: article.seo?.title ?? article.title,
    description,
    path: `/article/${article.slug}`,
    type: "article",
    image: article.imageIsPlaceholder ? null : article.image,
    noindex: article.noindex === true || plainTextWordCount(article.body) < 400,
  });
  return {
    ...meta,
    openGraph: {
      ...meta.openGraph,
      publishedTime: article.publishedAt,
      ...(article.updatedAt ? { modifiedTime: article.updatedAt } : {}),
      section: article.sectionName,
      ...(article.tags?.length ? { tags: article.tags } : {}),
    },
  };
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });
const bylineDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2);

function articleVideoJsonLd(
  article: { title: string; dek: string; body?: string[] },
  articleUrl: string,
) {
  const embeds = new Set<string>();
  for (const block of article.body ?? []) {
    for (const match of block.matchAll(/<iframe\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
      try {
        const url = new URL(match[1]);
        const host = url.hostname.toLowerCase();
        const supported =
          ((host === "youtube.com" || host === "www.youtube.com" ||
            host === "youtube-nocookie.com" || host === "www.youtube-nocookie.com") &&
            /^\/embed\/[A-Za-z0-9_-]+/.test(url.pathname)) ||
          (host === "player.vimeo.com" && /^\/video\/\d+/.test(url.pathname)) ||
          ((host === "dailymotion.com" || host === "www.dailymotion.com") &&
            /^\/embed\/video\/[A-Za-z0-9]+/.test(url.pathname));
        if (supported) embeds.add(url.toString());
      } catch {
        continue;
      }
    }
  }
  return [...embeds].map((embedUrl) => ({
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: article.title,
    description: article.dek,
    embedUrl,
    isPartOf: { "@type": "NewsArticle", mainEntityOfPage: articleUrl },
  }));
}

function OwnerStats({ stats }: { stats: { views: number; readers: number; saved: number } }) {
  return (
    <dl className="owner-stats" aria-label="Your story's performance">
      <div>
        <dt>Views</dt>
        <dd>{stats.views}</dd>
      </div>
      <div>
        <dt>Readers</dt>
        <dd>{stats.readers}</dd>
      </div>
      <div>
        <dt>Saves</dt>
        <dd>{stats.saved}</dd>
      </div>
    </dl>
  );
}

async function ArticleContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const { scheduled, comment } = await searchParams;
  const viewer = await getViewer();
  const user = viewer.user;
  const data = await getArticle(
    slug,
    user
      ? { id: user.id, role: user.role, desks: user.desks, plan: viewer.plan, flags: viewer.flags }
      : { flags: viewer.flags },
  );
  if (!data) notFound();
  const { article, related, ownerId, stats, bodyGated } = data;
  const relatedWebStories = await listWebStories({
    publicOnly: true,
    desk: article.section,
    limit: 3,
    sort: "featured",
  });
  const isOwner = Boolean(user && ownerId && ownerId === user.id);
  // The body itself was truncated on the server for under-entitled readers —
  // `bodyGated` only decides whether the paywall block is shown. Premium
  // levels get the subscription pitch; everything else stays open.
  const gated = bodyGated;
  const saved = user ? await isBookmarked(new ObjectId(user.id), slug) : false;
  const hasDistinctUpdatedAt = Boolean(
    article.updatedAt &&
      new Date(article.updatedAt).getTime() !== new Date(article.publishedAt).getTime(),
  );

  // Compact follow buttons appear only for credits backed by an editorial
  // account (external/desk bylines have nothing to follow).
  const credits = (article.credits?.length
    ? article.credits
    : [{ name: article.author }]
  ).map((credit) => ({ ...credit, name: stripByPrefix(credit.name) }));
  const followableAuthors = await resolveEditorialAuthors(
    [...new Set(credits.map((credit) => credit.slug).filter((s): s is string => Boolean(s)))],
  );
  const followStatuses = await getFollowStatuses(
    user?.id,
    [...followableAuthors.keys()].map((slug) => ({ targetType: "author" as const, targetId: slug })),
  );
  const primaryRegisteredAuthor = credits
    .map((credit) => (credit.slug ? followableAuthors.get(credit.slug) : undefined))
    .find((author) => Boolean(author));
  const firstCreditAuthor = credits[0]?.slug
    ? followableAuthors.get(credits[0].slug)
    : undefined;
  const body = article.body ?? [];
  const hasArticleContent = body.some((block) =>
    block.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").trim(),
  );
  const quote = resolvePullQuote(article.pullQuote, body);
  const isDeepDive = article.articleType === "deep-dive";
  // Auto table of contents — headings pulled from the rendered blocks and
  // anchor ids injected into each matching block. Gated readers see no TOC:
  // it would sketch the protected structure from the preview alone.
  const toc: { id: string; text: string }[] = [];
  const displayBody =
    isDeepDive && !gated
      ? body.map((paragraph, index) =>
          paragraph.replace(/<h2(\s[^>]*)?>/i, (match) => {
            const text = paragraph
              .replace(/<[^>]+>/g, "")
              .trim()
              .slice(0, 80);
            if (!text) return match;
            const id = `section-${index}`;
            toc.push({ id, text });
            return match.replace(/>$/, ` id="${id}">`);
          }),
        )
      : body;
  const sectionHref = `/${article.section}`;
  const articleUrl = canonical(`/article/${article.slug}`);
  const breadcrumbItems = [
    { name: "Home", url: canonical("/") },
    { name: article.sectionName, url: canonical(sectionHref) },
    ...(article.subsection && article.subsectionName
      ? [{ name: article.subsectionName, url: canonical(`${sectionHref}/${article.subsection}`) }]
      : []),
    { name: article.title, url: articleUrl },
  ];
  const paywalled = article.accessLevel !== "public";
  const topics = [...new Set([...(article.topics ?? []), ...(article.tags ?? [])])];
  const newsArticleLd = {
    "@context": "https://schema.org",
    // The article-type map keeps structured data honest — analysis and
    // opinion stories declare their real form instead of NewsArticle.
    "@type": ARTICLE_TYPE_SCHEMA[isArticleType(article.articleType) ? article.articleType : DEFAULT_ARTICLE_TYPE],
    headline: article.title,
    description: article.dek,
    ...(article.imageIsPlaceholder
      ? {}
      : {
          image: [
            article.image.startsWith("/")
              ? canonical(article.image)
              : article.image,
          ],
        }),
    datePublished: article.publishedAt,
    dateModified: article.updatedAt ?? article.publishedAt,
    // Structured-data authorship follows the same rules as the rendered
    // byline: registered authors get their real profile URL, desks declare
    // the organisation, external names never borrow an internal profile.
    author: credits.map((credit) =>
      credit.kind === "desk"
        ? {
            "@type": "Organization",
            name: credit.name,
            ...(credit.url ? { url: canonical(credit.url) } : {}),
          }
        : {
            "@type": "Person",
            name: credit.name,
            ...(credit.slug
              ? { url: canonical(`/author/${credit.slug}`) }
              : credit.url
                ? { url: credit.url }
                : {}),
          },
    ),
    publisher: publisherJsonLd(),
    mainEntityOfPage: { "@type": "WebPage", "@id": articleUrl },
    articleSection: article.subsectionName ?? article.sectionName,
    inLanguage: "en-IN",
    isAccessibleForFree: !paywalled,
    ...(paywalled
      ? {
          hasPart: {
            "@type": "WebPageElement",
            isAccessibleForFree: false,
            cssSelector: ".paywall",
          },
        }
      : {}),
  };
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
  const videoLd = articleVideoJsonLd(article, articleUrl);

  return (
    <>
      <JsonLd data={newsArticleLd} />
      <JsonLd data={breadcrumbLd} />
      {videoLd.map((video) => <JsonLd key={video.embedUrl} data={video} />)}
      <ReadingProgress />
      <ReadTracker slug={article.slug} section={article.section} />
      {scheduled === "1" && article.status === "scheduled" && (
        <p className="cms-note" role="status">
          This story is scheduled — it goes live on{" "}
          {dateFormat.format(new Date(article.publishedAt))}, {article.publishedTime}. Only you can
          see it here for now.
        </p>
      )}
      <article className="story">
        <header className="story-head">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            {breadcrumbItems.map((item, index) => (
              <Fragment key={item.url}>
                {index > 0 && " · "}
                {index === breadcrumbItems.length - 1 ? (
                  <span aria-current="page">{item.name}</span>
                ) : (
                  <Link href={new URL(item.url).pathname}>{item.name}</Link>
                )}
              </Fragment>
            ))}
          </nav>
          <p className="story-kicker">
            <Link href={sectionHref} className="tag solid">
              {article.sectionName}
            </Link>
            {isArticleType(article.articleType) && LABELLED_TYPES.has(article.articleType) && (
              <span className="tag type">{ARTICLE_TYPE_LABELS[article.articleType]}</span>
            )}
            {article.sponsored && <span className="tag sponsored">Sponsored</span>}
            {article.breaking && <span className="tag live">Breaking</span>}
            {article.accessLevel === "premium-plus" && (
              <span className="tag premium-plus">Premium Plus</span>
            )}
            {article.earlyAccess && (
              <span className="tag early-access">Early access</span>
            )}
            {article.city}
          </p>
          <h1>{article.title}</h1>
          <p className="dek">{article.dek}</p>
          {article.earlyAccess && (
            <p className="early-access-note">
              {gated
                ? "This story is in early access for Premium Plus members — "
                : "You're reading this early with Premium Plus — "}
              it opens to everyone on{" "}
              {dateFormat.format(new Date(article.earlyAccess.releaseAt))},{" "}
              {new Date(article.earlyAccess.releaseAt).toLocaleTimeString("en-IN", {
                hour: "numeric",
                minute: "2-digit",
              })}{" "}
              — in <EarlyAccessCountdown releaseAt={article.earlyAccess.releaseAt} />.
            </p>
          )}
          {article.seriesSlug && article.seriesName && (
            <p className="story-series">
              In the series{" "}
              <Link href={`/series/${article.seriesSlug}`}>{article.seriesName} →</Link>
            </p>
          )}
          <div className={styles.strip}>
            <div className={styles.identity}>
              {primaryRegisteredAuthor ? (
                <AvatarImg
                  src={primaryRegisteredAuthor.photo}
                  name={primaryRegisteredAuthor.name}
                  avatarSeed={primaryRegisteredAuthor.avatarSeed}
                  avatarStyle={primaryRegisteredAuthor.avatarStyle}
                  size={44}
                  className={styles.avatar}
                  alt=""
                />
              ) : (
                <span className={styles.avatar} aria-hidden="true">
                  {initials(stripByPrefix(article.author))}
                </span>
              )}
              <div className={styles.metadata}>
                <p
                  className={styles.byline}
                  title={`By ${credits.map((credit) => credit.name).join(", ")}`}
                >
                  By{" "}
                  {credits.map((credit, index) => {
                    const author = credit.slug ? followableAuthors.get(credit.slug) : undefined;
                    const ownByline = Boolean(user && author?.userId === user.id);
                    return (
                      <Fragment key={`${credit.slug ?? credit.url ?? credit.name}-${index}`}>
                        {index > 0 && ", "}
                        {credit.kind === "desk" && credit.url ? (
                          // Editorial desk byline → the desk's public page.
                          <Link href={credit.url}>{credit.name}</Link>
                        ) : credit.slug ? (
                          // Registered author → canonical public profile slug.
                          <Link href={`/author/${credit.slug}`}>{credit.name}</Link>
                        ) : credit.url ? (
                          // External author — only when the editor supplied an
                          // explicit profile URL; otherwise plain text.
                          <a href={credit.url} rel="noopener noreferrer" target="_blank">
                            {credit.name}
                          </a>
                        ) : (
                          credit.name
                        )}
                        {author && !ownByline && (
                          <FollowButton
                            targetType="author"
                            targetId={credit.slug!}
                            signedIn={Boolean(user)}
                            returnTo={`/article/${article.slug}`}
                            variant="compact"
                            initial={followStatuses.get(`author:${credit.slug}`)}
                          />
                        )}
                      </Fragment>
                    );
                  })}
                  {article.authorRole && (
                    <>
                      <span className={styles.separator}> · </span>
                      <span className={styles.role}>{article.authorRole}</span>
                    </>
                  )}
                </p>
                <p
                  className={styles.metaLine}
                  title={[
                    `${bylineDateFormat.format(new Date(article.publishedAt))}, ${article.publishedTime}`,
                    hasDistinctUpdatedAt
                      ? `Updated ${bylineDateFormat.format(new Date(article.updatedAt ?? article.publishedAt))}, ${article.updatedTime}`
                      : undefined,
                    `${article.readMinutes} min read`,
                    ...(article.locations ?? []),
                  ].filter(Boolean).join(" · ")}
                >
                  <time dateTime={article.publishedAt}>
                    Published {bylineDateFormat.format(new Date(article.publishedAt))},{" "}
                    {article.publishedTime}
                  </time>
                  {hasDistinctUpdatedAt && (
                    <time dateTime={article.updatedAt}>
                      {" "}
                      · Updated {bylineDateFormat.format(
                        new Date(article.updatedAt ?? article.publishedAt),
                      )},{" "}
                      {article.updatedTime}
                    </time>
                  )}
                  {" · "}
                  {article.readMinutes} min read
                  {article.locations && article.locations.length > 0 && (
                    <> · {article.locations.join(" · ")}</>
                  )}
                </p>
              </div>
            </div>
            <div className={styles.actions}>
              <ShareButtons title={article.title} />
              <SaveButton
                slug={article.slug}
                section={article.section}
                initialSaved={saved}
                signedIn={Boolean(user)}
              />
              {isOwner && (
                <div className={styles.staffActions}>
                  <span className={styles.divider} aria-hidden="true" />
                  <OwnerActions slug={article.slug} published={article.status === "published"} />
                </div>
              )}
            </div>
          </div>
        </header>

        <figure className="story-cover">
          <div className="story-cover-image">
            <ArticleImage
              article={article}
              alt={article.imageAlt || article.title}
              loading="eager"
              fetchPriority="high"
              sizes="(max-width: 1000px) 100vw, 1000px"
            />
          </div>
          {(article.imageCaption || article.imageCredit) && (
            <figcaption className="figcap">
              {article.imageCaption}
              {article.imageCredit && (
                <span>{article.imageCaption ? " · " : ""}Credit: {article.imageCredit}</span>
              )}
            </figcaption>
          )}
        </figure>

        <div className="story-content-layout">
          <div className="story-body">
          {isDeepDive && (article.executiveSummary || article.keyTakeaways?.length || toc.length > 0) && (
            <aside className="deep-dive-brief" aria-label="Report brief">
              {article.executiveSummary && (
                <section className="dd-summary">
                  <h2>Executive summary</h2>
                  <p>{article.executiveSummary}</p>
                </section>
              )}
              {article.keyTakeaways && article.keyTakeaways.length > 0 && (
                <section className="dd-takeaways">
                  <h2>Key takeaways</h2>
                  <ul>
                    {article.keyTakeaways.map((point, index) => (
                      <li key={index}>{point}</li>
                    ))}
                  </ul>
                </section>
              )}
              {toc.length > 0 && (
                <nav className="dd-toc" aria-label="In this report">
                  <h2>In this report</h2>
                  <ol>
                    {toc.map((entry) => (
                      <li key={entry.id}>
                        <a href={`#${entry.id}`}>{entry.text}</a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}
            </aside>
          )}
          {/* For gated readers `body` is already the server-truncated
              preview — render it whole, never re-slice it here. */}
          {displayBody.map((paragraph, index) => (
            <Fragment key={index}>
              {quote && index === 2 && (
                <blockquote className="pull-quote">
                  <p>{quote}</p>
                  <cite>From the story</cite>
                </blockquote>
              )}
              {/* Body blocks are sanitized HTML from the newsroom editor;
                  visualization blocks swap in the rendered chart. */}
              <ArticleBodyBlock html={paragraph} imageAlt={article.imageAlt || article.title} />
            </Fragment>
          ))}
          {hasArticleContent && <AdSlot placement="article-body" />}
          {gated && (
            <section className="paywall" aria-label="Premium story">
              <span className={`premium-badge${article.accessLevel === "premium-plus" ? " plus" : ""}`}>
                {article.accessLevel === "premium-plus" ? "Premium Plus" : "Premium"}
              </span>
              <h2>
                {article.accessLevel === "premium-plus"
                  ? "This story is for Premium Plus members"
                  : "This story is for Premium subscribers"}
              </h2>
              <p>
                {user
                  ? article.accessLevel === "premium-plus"
                    ? "Your plan doesn't include this story — upgrade to Premium Plus for deep-dives, audio and early access."
                    : "Your current plan doesn't include premium stories — upgrade to keep reading."
                  : "Sign in or subscribe to read the full story."}
              </p>
              <Link href="/subscribe" className="button">
                {article.accessLevel === "premium-plus" ? "Get Premium Plus" : "Subscribe to Premium"}
              </Link>
              {!user && (
                <p className="paywall-note">
                  Already a subscriber? <Link href="/signin">Sign in</Link>.
                </p>
              )}
            </section>
          )}

          {topics.length > 0 && (
            <ul className="story-tags" aria-label="Topics">
              {topics.map((tag) => {
                const slug = topicSlug(tag);
                return slug ? (
                  <li key={tag} className="tag ink">
                    <Link href={`/topic/${slug}`}>{tag}</Link>
                  </li>
                ) : null;
              })}
            </ul>
          )}

          {!gated && article.sources && article.sources.length > 0 && (
            <section className="story-sources" aria-label="Sources">
              <h2>Sources</h2>
              <ul>
                {article.sources.map((source, index) => (
                  <li key={index}>
                    <a href={source.url} target="_blank" rel="noopener noreferrer">
                      {source.label}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {credits[0]?.slug && (
            <aside className="author-box" aria-label="About the author">
              {firstCreditAuthor ? (
                <AvatarImg
                  src={firstCreditAuthor.photo}
                  name={credits[0].name}
                  avatarSeed={firstCreditAuthor.avatarSeed}
                  avatarStyle={firstCreditAuthor.avatarStyle}
                  size={60}
                  className="avatar large"
                  alt=""
                />
              ) : (
                <span className="avatar large" aria-hidden="true">
                  {initials(stripByPrefix(article.author))}
                </span>
              )}
              <div>
                <span className="kicker">About the author</span>
                <h3>
                  <Link href={`/author/${credits[0].slug}`}>{credits[0].name}</Link>
                </h3>
                {article.authorRole && <p className="author-role">{article.authorRole}</p>}
                {cleanPublicBio(article.authorBio) && (
                  <p>{cleanPublicBio(article.authorBio)}</p>
                )}
              </div>
            </aside>
          )}
          </div>

          {hasArticleContent && displayBody.length >= 4 && (
            <aside className="story-sidebar" aria-label="Article sidebar">
              <AdSlot placement="article-sidebar" />
            </aside>
          )}
        </div>

        {isOwner && stats && <OwnerStats stats={stats} />}

        <Suspense fallback={null}>
          <ArticleAudioSlot slug={article.slug} />
        </Suspense>
      </article>

      {hasArticleContent && (
        <ArticleComments
          articleId={article.slug}
          initialCommentId={comment}
          signedIn={Boolean(user)}
          canComment={canUserComment(user)}
          userId={user?.id ?? null}
          canModerate={user?.role === "admin" || user?.role === "editor"}
          initialCount={Number(article.commentCount ?? 0)}
        />
      )}

      {hasArticleContent && related.length > 0 && (
        <section className="band related" aria-labelledby="related-heading">
          <div className="sec-head">
            <h2 id="related-heading">More in {article.sectionName}</h2>
            <span className="rule" aria-hidden="true" />
            <Link href={sectionHref} className="more">
              All {article.sectionName} →
            </Link>
          </div>
          <AdSlot placement="related-stories" />
          <div className="grid">
            {related.map((item) => (
              <ArticleCard key={item.slug} article={item} showSection={false} />
            ))}
          </div>
        </section>
      )}
      {relatedWebStories.stories.length > 0 && (
        <section className="home-web-stories" aria-label={`Web Stories from ${article.sectionName}`}>
          <div className="section-head">
            <h2>Web Stories from {article.sectionName}</h2>
            <Link href="/web-stories" className="more">All Web Stories →</Link>
          </div>
          <div className="web-story-grid story-horizontal">
            {relatedWebStories.stories.map((story) => (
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

export default function ArticlePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ArticleContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
