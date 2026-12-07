import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { Fragment, Suspense } from "react";
import AdSlot from "@/components/AdSlot";
import ArticleCard, { ArticleImage } from "@/components/ArticleCard";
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
import { getSessionUser } from "@/lib/auth";
import { getFollowStatuses } from "@/lib/follows";
import { isEditorial } from "@/lib/roles";
import { authorSlug, resolveEditorialAuthors } from "@/lib/queries";
import { isBookmarked } from "@/lib/reading";
import { canonical, pageMeta, publisherJsonLd } from "@/lib/seo";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ scheduled?: string }>;
};

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const data = await getArticle(slug);
  if (!data) return {};
  const { article } = data;
  const meta = pageMeta({
    title: article.seo?.title ?? article.title,
    description: article.seo?.description ?? article.dek,
    path: `/article/${article.slug}`,
    type: "article",
    image: article.image,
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

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2);

async function ArticleContent({ params, searchParams }: Props) {
  const { slug } = await params;
  const { scheduled } = await searchParams;
  const user = await getSessionUser();
  const data = await getArticle(
    slug,
    user ? { id: user.id, role: user.role, desks: user.desks } : undefined,
  );
  if (!data) notFound();
  const { article, related, ownerId, stats } = data;
  const isOwner = Boolean(user && ownerId && ownerId === user.id);
  // Premium stories open to paying plans, the newsroom and the author —
  // everyone else gets the lead and a subscribe prompt instead of the body.
  const gated = Boolean(
    article.premium &&
      !isOwner &&
      !isEditorial(user?.role) &&
      user?.plan !== "premium" &&
      user?.plan !== "premium-plus",
  );
  const saved = user ? await isBookmarked(new ObjectId(user.id), slug) : false;

  // Compact follow buttons appear only for credits backed by an editorial
  // account (a plain string byline has nothing to follow).
  const credits = article.credits?.length
    ? article.credits
    : [{ name: article.author, slug: authorSlug(article.author) }];
  const followableAuthors = await resolveEditorialAuthors(
    [...new Set(credits.map((credit) => credit.slug).filter(Boolean))],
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
    "@type": "NewsArticle",
    headline: article.title,
    description: article.dek,
    image: [article.image],
    datePublished: article.publishedAt,
    dateModified: article.updatedAt ?? article.publishedAt,
    author: credits.map((credit) => ({
      "@type": "Person",
      name: credit.name,
      ...(credit.slug ? { url: canonical(`/author/${credit.slug}`) } : {}),
    })),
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
            {article.breaking && <span className="tag live">Breaking</span>}
            {article.city}
          </p>
          <h1>{article.title}</h1>
          <p className="dek">{article.dek}</p>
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
                    <Fragment key={`${credit.slug}-${index}`}>
                      {index > 0 && ", "}
                      {credit.slug ? (
                        <Link href={`/author/${credit.slug}`}>{credit.name}</Link>
                      ) : (
                        credit.name
                      )}
                      {author && !ownByline && (
                        <FollowButton
                          targetType="author"
                          targetId={credit.slug}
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
          {isOwner && stats && (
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
          )}
        </header>

        <figure className="story-cover">
          <ArticleImage article={article} alt={article.imageAlt || article.title} />
          {article.caption && <figcaption className="figcap">{article.caption}</figcaption>}
        </figure>

        <div className="story-body">
          <EmbedHydrator />
          {(gated ? body.slice(0, 1) : body).map((paragraph, index) => (
            <Fragment key={index}>
              {quote && index === 2 && (
                <blockquote className="pull-quote">
                  <p>{quote}</p>
                  <cite>From the story</cite>
                </blockquote>
              )}
              {/* Body blocks are sanitized HTML from the newsroom editor. */}
              <div dangerouslySetInnerHTML={{ __html: paragraph }} />
            </Fragment>
          ))}
          {gated && (
            <section className="paywall" aria-label="Premium story">
              <span className="premium-badge">Premium</span>
              <h2>This story is for Premium subscribers</h2>
              <p>
                {user
                  ? "Your current plan doesn't include premium stories — upgrade to keep reading."
                  : "Sign in or subscribe to read the full story."}
              </p>
              <Link href="/subscribe" className="button">
                Subscribe to Premium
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

          {article.authorBio && (
            <aside className="author-box" aria-label="About the author">
              <span className="avatar large" aria-hidden="true">
                {initials(article.author)}
              </span>
              <div>
                <span className="kicker">About the author</span>
                <h3>
                  <Link href={`/author/${authorSlug(article.author)}`}>{article.author}</Link>
                </h3>
                <p>{article.authorBio}</p>
              </div>
            </aside>
          )}
        </div>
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
