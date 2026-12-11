import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { Fragment, Suspense } from "react";
import AdSlot from "@/components/AdSlot";
import ArticleAudioSlot from "@/components/ArticleAudioSlot";
import ArticleBodyBlock from "@/components/ArticleBodyBlock";
import AudioGenerateButton from "@/components/AudioGenerateButton";
import ArticleCard, { ArticleImage } from "@/components/ArticleCard";
import EarlyAccessCountdown from "@/components/EarlyAccessCountdown";
import EmbedHydrator from "@/components/EmbedHydrator";
import FollowButton from "@/components/FollowButton";
import JsonLd from "@/components/JsonLd";
import OwnerActions from "@/components/OwnerActions";
import ReadTracker from "@/components/ReadTracker";
import ReadingProgress from "@/components/ReadingProgress";
import SaveButton from "@/components/SaveButton";
import ShareButtons from "@/components/ShareButtons";
import { PageSkeleton } from "@/components/States";
import { getArticle } from "@/lib/api";
import { articleSourceVersion } from "@/lib/articleTranslations";
import { collections, connect } from "@/lib/db";
import { getViewer } from "@/lib/access";
import { getFollowStatuses } from "@/lib/follows";
import { isEditorial } from "@/lib/roles";
import { resolveEditorialAuthors } from "@/lib/queries";
import { isBookmarked } from "@/lib/reading";
import { canonical, pageMeta, publisherJsonLd } from "@/lib/seo";
import { requestLang } from "@/lib/requestLang";
import {
  ARTICLE_TYPE_LABELS,
  ARTICLE_TYPE_SCHEMA,
  DEFAULT_ARTICLE_TYPE,
  isArticleType,
  LABELLED_TYPES,
} from "@/lib/taxonomy";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ scheduled?: string }>;
};

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const [data, locale] = await Promise.all([getArticle(slug), requestLang()]);
  if (!data) return {};
  const { article } = data;
  await connect();
  const source = await collections.articles.findOne(
    { slug },
    {
      projection: {
        title: 1, dek: 1, lead: 1, summary: 1, body: 1, seo: 1,
        seoTitle: 1, seoDescription: 1, poll: 1, quiz: 1, image: 1,
        imageAlt: 1, imageCaption: 1, images: 1, imageCaptions: 1,
        pullQuote: 1, updatedAt: 1,
      },
    },
  );
  const publishedTranslations = source
    ? await collections.articleTranslations
        .find({ articleId: source._id, status: "published" })
        .toArray()
    : [];
  const currentVersion = source ? articleSourceVersion(source) : "";
  const currentLanguages = new Set(
    publishedTranslations
      .filter((translation) => translation.sourceVersion === currentVersion)
      .map((translation) => translation.language),
  );
  const hasLocalizedArticle = locale === "en" || currentLanguages.has(locale);
  const englishUrl = canonical(`/article/${article.slug}`);
  const languages: Record<string, string> = {
    en: englishUrl,
    "x-default": englishUrl,
  };
  for (const language of currentLanguages) {
    languages[language] = canonical(`/${language}/india/${article.slug}`);
  }
  const canonicalUrl =
    locale !== "en" && hasLocalizedArticle
      ? canonical(`/${locale}/india/${article.slug}`)
      : englishUrl;
  const meta = pageMeta({
    title: article.seo?.title ?? article.title,
    description: article.seo?.description ?? article.dek,
    path: canonicalUrl.replace(/^https?:\/\/[^/]+/, ""),
    type: "article",
    image: article.image,
  });
  return {
    ...meta,
    alternates: { canonical: canonicalUrl, languages },
    ...(hasLocalizedArticle ? {} : { robots: { index: false, follow: true } }),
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

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2);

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
  const { scheduled } = await searchParams;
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
  const isOwner = Boolean(user && ownerId && ownerId === user.id);
  // The body itself was truncated on the server for under-entitled readers —
  // `bodyGated` only decides whether the paywall block is shown. Premium
  // levels get the subscription pitch; everything else stays open.
  const gated = bodyGated;
  const saved = user ? await isBookmarked(new ObjectId(user.id), slug) : false;

  // Compact follow buttons appear only for credits backed by an editorial
  // account (external/desk bylines have nothing to follow).
  const credits = article.credits?.length
    ? article.credits
    : [{ name: article.author }];
  const followableAuthors = await resolveEditorialAuthors(
    [...new Set(credits.map((credit) => credit.slug).filter((s): s is string => Boolean(s)))],
  );
  const followStatuses = await getFollowStatuses(
    user?.id,
    [...followableAuthors.keys()].map((slug) => ({ targetType: "author" as const, targetId: slug })),
  );
  const body = article.body ?? [];
  // Longer stories get a pull quote shown mid-story: the author's own line
  // when set, nothing when they turned it off, otherwise the opening
  // sentence of the closing paragraph.
  const quote =
    article.pullQuote === false
      ? undefined
      : typeof article.pullQuote === "string" && article.pullQuote.trim()
        ? article.pullQuote.trim()
        : body.length >= 4
          ? body[body.length - 1].replace(/<[^>]*>/g, " ").match(/^.+?[.!?](?=\s|$)/)?.[0]
          : undefined;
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
  const newsArticleLd = {
    "@context": "https://schema.org",
    // The article-type map keeps structured data honest — analysis and
    // opinion stories declare their real form instead of NewsArticle.
    "@type": ARTICLE_TYPE_SCHEMA[isArticleType(article.articleType) ? article.articleType : DEFAULT_ARTICLE_TYPE],
    headline: article.title,
    description: article.dek,
    image: [article.image],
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
    isAccessibleForFree: !article.premium,
    ...(article.premium ? { hasPart: { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: ".paywall" } } : {}),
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

  return (
    <>
      <JsonLd data={newsArticleLd} />
      <JsonLd data={breadcrumbLd} />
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
            <Link href="/">Home</Link> · <Link href={sectionHref}>{article.sectionName}</Link>
            {article.subsection && article.subsectionName && (
              <>
                {" "}
                ·{" "}
                <Link href={`${sectionHref}/${article.subsection}`}>
                  {article.subsectionName}
                </Link>
              </>
            )}{" "}
            · <span>{article.city}</span>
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
          <div className="byrow">
            <span className="avatar" aria-hidden="true">
              {initials(article.author)}
            </span>
            <div className="by-info">
              <p className="by-name">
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
              </p>
              <p className="by-meta">
                {article.authorRole && <>{article.authorRole} · </>}
                <time dateTime={article.publishedAt}>
                  {dateFormat.format(new Date(article.publishedAt))}, {article.publishedTime}
                </time>
                {article.updatedAt && (
                  <time dateTime={article.updatedAt}>
                    {" "}
                    · Updated {dateFormat.format(new Date(article.updatedAt))},{" "}
                    {article.updatedTime}
                  </time>
                )}{" "}
                · {article.readMinutes} min read
                {article.locations && article.locations.length > 0 && (
                  <> · {article.locations.join(" · ")}</>
                )}
              </p>
            </div>
            <div className="story-actions">
              <ShareButtons title={article.title} />
              <SaveButton
                slug={article.slug}
                section={article.section}
                initialSaved={saved}
                signedIn={Boolean(user)}
              />
              {isOwner && (
                <OwnerActions slug={article.slug} published={article.status === "published"} />
              )}
            </div>
          </div>
        </header>

        <figure className="story-cover">
          <ArticleImage article={article} alt={article.imageAlt || article.title} />
          {article.caption && <figcaption className="figcap">{article.caption}</figcaption>}
        </figure>

        <div className="story-body">
          <EmbedHydrator />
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
              <ArticleBodyBlock html={paragraph} />
            </Fragment>
          ))}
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

          {article.tags && article.tags.length > 0 && (
            <ul className="story-tags" aria-label="Topics">
              {article.tags.map((tag) => (
                <li key={tag} className="tag ink">
                  {tag}
                </li>
              ))}
            </ul>
          )}

          {!gated && article.sources && article.sources.length > 0 && (
            <section className="story-sources" aria-label="Sources">
              <h2>Sources</h2>
              <ul>
                {article.sources.map((source, index) => (
                  <li key={index}>
                    <a href={source.url} target="_blank" rel="noopener">
                      {source.label}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {article.authorBio && credits[0]?.slug && (
            <aside className="author-box" aria-label="About the author">
              <span className="avatar large" aria-hidden="true">
                {initials(article.author)}
              </span>
              <div>
                <span className="kicker">About the author</span>
                <h3>
                  <Link href={`/author/${credits[0].slug}`}>{article.author}</Link>
                </h3>
                <p>{article.authorBio}</p>
              </div>
            </aside>
          )}
        </div>

        {isOwner && stats && <OwnerStats stats={stats} />}

        {isEditorial(user?.role) && (
          <AudioGenerateButton slug={article.slug} />
        )}
        <Suspense fallback={null}>
          <ArticleAudioSlot slug={article.slug} />
        </Suspense>
      </article>

      <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE ?? ""} />

      {related.length > 0 && (
        <section className="band related" aria-labelledby="related-heading">
          <div className="sec-head">
            <h2 id="related-heading">More in {article.sectionName}</h2>
            <span className="rule" aria-hidden="true" />
            <Link href={sectionHref} className="more">
              All {article.sectionName} →
            </Link>
          </div>
          <div className="grid">
            {related.map((item) => (
              <ArticleCard key={item.slug} article={item} showSection={false} />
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
