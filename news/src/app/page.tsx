import Link from "next/link";
import { Fragment, Suspense, type CSSProperties } from "react";
import AdSlot from "@/components/AdSlot";
import ArticleCard, { ArticleImage, Meta, shortArticleAuthor } from "@/components/ArticleCard";
import EditorsPicks from "@/components/EditorsPicks";
import SaveButton from "@/components/SaveButton";
import JsonLd from "@/components/JsonLd";
import { Empty, Offline, PageSkeleton } from "@/components/States";
import ArchiveSection from "@/components/ArchiveSection";
import { ScrollReveal, StaggerContainer, StaggerItem } from "@/components/ScrollReveal";
import ArticleLayoutRenderer from "@/components/editorial/ArticleLayoutRenderer";
import FollowingHomeSection from "@/components/FollowingHomeSection";
import SectionNavigator from "@/components/navigation/SectionNavigator";
import { getEditorsPicks, getHome, getPageLayout, type Article } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { followingFeedForSources, myFollows } from "@/lib/follows";
import { marketSlug } from "@/lib/markets";
import { blockAnimation, defaultPageConfig, type LayoutBlock } from "@/lib/layouts";
import { fetchSavedSlugs } from "@/lib/queries";
import { canonical, pageMeta, publisherJsonLd, SITE_NAME } from "@/lib/seo";

export const metadata = pageMeta({
  title: "World, business and culture news",
  description:
    "Good Morning Indian is an independent daily covering world, business, technology and culture — reported with care.",
  path: "/",
});

const initials = (name: string) =>
  name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2);

const STAGGERABLE_HOME_BLOCKS = new Set<NonNullable<LayoutBlock["homepageBlockType"]>>([
  "latest-news",
  "more-top-stories",
  "following",
  "across-desks",
  "news-this-week",
  "desk-collections",
  "most-read",
]);

const articleKey = (article: Article) =>
  article.id || article.url || article.slug;

const editorialPhotoScore = (article: Article) => {
  if (article.imageIsPlaceholder) return 0;
  const image = article.image.toLowerCase();
  if (/(?:logo|icon|graphic|placeholder|white[-_ ]?background)/i.test(image)) return 1;
  return 3;
};

const selectHeroLead = (articles: Article[]) =>
  [...articles].sort(
    (a, b) => editorialPhotoScore(b) - editorialPhotoScore(a),
  )[0];

const HOME_SIDEBAR_BLOCKS = new Set<NonNullable<LayoutBlock["homepageBlockType"]>>([
  "most-read",
  "markets",
  "morning-briefing",
]);

const usesStaggeredAnimation = (block: LayoutBlock) => {
  const animation = blockAnimation(block);
  return Boolean(
    animation.enabled &&
      animation.type === "staggered" &&
      block.homepageBlockType &&
      STAGGERABLE_HOME_BLOCKS.has(block.homepageBlockType),
  );
};

function Columnist({ article }: { article: Article }) {
  return (
    <div className="columnist">
      <span className="avatar" aria-hidden="true">
        {initials(article.author)}
      </span>
      <div>
        <strong>{shortArticleAuthor(article.author)}</strong>
        <span>{article.subsectionName ?? article.sectionName}</span>
      </div>
    </div>
  );
}

function AdminLayoutDots({ blocks }: { blocks: LayoutBlock[] }) {
  return (
    <nav className="admin-layout-dots" aria-label="Homepage layout sections">
      {blocks.filter((block) => block.enabled).map((block) => (
        <Link
          key={block.id}
          href="/admin/layouts"
          className="admin-layout-dot"
          aria-label={`Edit ${block.title} layout`}
          title={`Edit ${block.title}`}
        >
          <span aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}

async function HomeContent() {
  const [home, picks, user, savedHomeLayout] = await Promise.all([
    getHome(),
    getEditorsPicks(),
    getSessionUser(),
    getPageLayout("home"),
  ]);
  if (!home) return <Offline />;
  const homeLayout = savedHomeLayout ?? defaultPageConfig("home");
  const { lead, briefs, briefsFallback, top, across, deskCollections, mostRead, markets, opinion, pictures } = home;
  if (!lead) return <Empty />;
  const usedArticleIds = new Set<string>();
  const heroLead = selectHeroLead([lead, ...briefs, ...top, ...across]) ?? lead;
  const takeUnique = (articles: Article[], limit = Number.POSITIVE_INFINITY) => {
    const visible: Article[] = [];
    for (const article of articles) {
      if (visible.length >= limit) break;
      const key = articleKey(article);
      if (usedArticleIds.has(key)) continue;
      usedArticleIds.add(key);
      visible.push(article);
    }
    return visible;
  };

  // "From your following" — only for signed-in readers who follow something.
  const followed = user ? await myFollows(user.id) : null;
  const followingFeedData =
    followed && (followed.desks.length || followed.authors.length)
      ? await followingFeedForSources(user!.id, followed, { pageSize: 5 })
      : null;
  const followingStrip = followingFeedData?.articles.slice(0, 5) ?? [];
  const savedHomeCandidates = [...new Set(
    [heroLead, ...across, ...followingStrip].map((article) => article.slug),
  )];
  const homeSavedSlugs =
    user && savedHomeCandidates.length
      ? await fetchSavedSlugs(user.id, savedHomeCandidates)
      : [];
  const homeSavedSet = new Set(homeSavedSlugs);
  // Editorial display headline where one exists; the stored title stays the
  // canonical fallback and is never overwritten.
  const leadTitle = heroLead.seoTitle?.trim() || heroLead.title;
  const leadLocation = heroLead.locations?.[0]?.trim() || heroLead.city.trim();
  const blocks = [...homeLayout.blocks].sort((a, b) => a.displayOrder - b.displayOrder);
  const frontTypes = new Set(["main-hero", "latest-news", "more-top-stories"]);
  const frontOrder = blocks
    .filter((block) => frontTypes.has(block.homepageBlockType ?? ""))
    .map((block) => block.homepageBlockType);
  const stockFrontOrder =
    frontOrder.join(",") === "main-hero,latest-news,more-top-stories";
  const frontStyle = (block: LayoutBlock) => {
    if (!stockFrontOrder) return { order: block.displayOrder };
    return undefined;
  };
  const compassAttributes = (block: LayoutBlock) => ({
    id: `gmi-home-${encodeURIComponent(block.id)}`,
    "data-news-compass-section": "",
    "data-news-compass-label": block.title,
    "data-news-compass-order": block.displayOrder,
  });
  const compassDataProps = (block: LayoutBlock) => ({
    dataCompassSection: "",
    dataCompassLabel: block.title,
    dataCompassOrder: block.displayOrder,
  });
  const compassComponentProps = (block: LayoutBlock) => ({
    id: `gmi-home-${encodeURIComponent(block.id)}`,
    ...compassDataProps(block),
  });
  const uniqueLimited = (block: LayoutBlock, articles: Article[]) =>
    takeUnique(articles, block.articleCount > 0 ? block.articleCount : Number.POSITIVE_INFINITY);
  const meetsMinimum = (block: LayoutBlock, count: number) => count >= (block.minArticleCount ?? 0);

  const heroBlock = blocks.find(
    (block) => block.enabled && block.homepageBlockType === "main-hero",
  );
  if (heroBlock && meetsMinimum(heroBlock, 1)) {
    usedArticleIds.add(articleKey(heroLead));
  }

  const renderHomeBlock = (block: LayoutBlock) => {
    if (!block.enabled) return null;
    const animation = blockAnimation(block);
    const staggered = usesStaggeredAnimation(block);
    const acrossGrid = (articles: Article[]) => {
      const visibleArticles = uniqueLimited(block, articles);
      const fiveCardLead = visibleArticles.length === 5;
      const card = (article: Article) => (
        <ArticleCard
          key={article.slug}
          article={article}
          variant="across"
          highlightBreakingDesk={article.breaking}
          signedIn={Boolean(user)}
          saved={homeSavedSet.has(article.slug)}
        />
      );
      if (!staggered) {
        return (
          <div className={`across-grid${fiveCardLead ? " across-grid-five" : ""}`}>
            {visibleArticles.map((article, index) =>
              fiveCardLead && index === 0
                ? <div key={article.slug} className="across-card-lead">{card(article)}</div>
                : card(article),
            )}
          </div>
        );
      }
      return (
        <StaggerContainer
          className={`across-grid${fiveCardLead ? " across-grid-five" : ""}`}
          duration={animation.duration}
        >
          {visibleArticles.map((article, index) =>
            fiveCardLead && index === 0
              ? (
                  <StaggerItem
                    as="div"
                    key={article.slug}
                    className="across-card-lead"
                    index={index}
                    delay={animation.staggerDelay}
                  >
                    {card(article)}
                  </StaggerItem>
                )
              : (
                  <StaggerItem key={article.slug} index={index} delay={animation.staggerDelay}>
                    {card(article)}
                  </StaggerItem>
                ),
          )}
        </StaggerContainer>
      );
    };
    switch (block.homepageBlockType) {
      case "main-hero":
        if (!meetsMinimum(block, 1)) return null;
        return (
          <article key={block.id} {...compassAttributes(block)} className="lead news-article-card news-article-lead" style={frontStyle(block)}>
            <Link href={`/article/${heroLead.slug}`} className="card-image" tabIndex={-1} aria-hidden="true">
              <ArticleImage
                article={heroLead}
                loading="eager"
                fetchPriority="high"
                sizes="(max-width: 640px) 100vw, (max-width: 1100px) 62vw, 48vw"
              />
            </Link>
            {heroLead.breaking ? (
              <>
                <Link
                  href={`/${heroLead.section}`}
                  className="kicker lead-desk breaking-desk news-article-kicker"
                >
                  {heroLead.sectionName}
                </Link>
                {leadLocation && <span className="kicker">{leadLocation}</span>}
              </>
            ) : (
              <Link
                href={`/${heroLead.section}`}
                className="kicker lead-desk news-article-kicker"
              >
                {heroLead.sectionName}{leadLocation ? ` · ${leadLocation}` : ""}
              </Link>
            )}
            <h1><Link href={`/article/${heroLead.slug}`}>{leadTitle}</Link></h1>
            <p className="dek news-card-excerpt">{heroLead.dek}</p>
            <div className="lead-meta-row article-card-meta-row">
              <Meta article={heroLead} />
              <SaveButton
                slug={heroLead.slug}
                section={heroLead.section}
                initialSaved={homeSavedSet.has(heroLead.slug)}
                signedIn={Boolean(user)}
              />
            </div>
          </article>
        );
      case "latest-news": {
        const items = uniqueLimited(block, briefs);
        if (!meetsMinimum(block, items.length)) return null;
        if (!items.length && block.hideEmptyBlocks !== false) return null;
        if (staggered) {
          return (
            <StaggerContainer
              key={block.id}
              as="aside"
              className="front-briefs"
              enabled={!frontTypes.has(block.homepageBlockType ?? "")}
              duration={animation.duration}
              style={frontStyle(block)}
              {...compassComponentProps(block)}
            >
              <h2 className="rule-heading">{briefsFallback ? "Latest news" : block.title}</h2>
              {items.map((article, index) => (
                <StaggerItem as="article" key={article.slug} index={index} delay={animation.staggerDelay} className="brief">
                  <h3><Link href={`/article/${article.slug}`}>{article.title}</Link></h3>
                  <p className="meta"><span>{article.publishedTime}</span><span>{article.readMinutes} min read</span></p>
                </StaggerItem>
              ))}
              <Link href={briefsFallback ? "/latest" : "/world"} className="more">
                {briefsFallback ? "Latest stories →" : "All world stories →"}
              </Link>
            </StaggerContainer>
          );
        }
        return (
          <aside key={block.id} {...compassAttributes(block)} className="front-briefs" style={frontStyle(block)}>
            <h2 className="rule-heading">{briefsFallback ? "Latest news" : block.title}</h2>
            {items.map((article) => (
              <article key={article.slug} className="brief">
                <h3><Link href={`/article/${article.slug}`}>{article.title}</Link></h3>
                <p className="meta"><span>{article.publishedTime}</span><span>{article.readMinutes} min read</span></p>
              </article>
            ))}
            <Link href={briefsFallback ? "/latest" : "/world"} className="more">
              {briefsFallback ? "Latest stories →" : "All world stories →"}
            </Link>
          </aside>
        );
      }
      case "more-top-stories": {
        const items = uniqueLimited(block, top);
        if (!meetsMinimum(block, items.length)) return null;
        if (!items.length && block.hideEmptyBlocks !== false) return null;
        const [topFeature, ...topRest] = items;
        const topRows = topRest.map((article, index) => {
          const row = (
            <>
              <Link href={`/article/${article.slug}`} className="top-thumb" tabIndex={-1} aria-hidden="true">
                <ArticleImage article={article} sizes="96px" />
              </Link>
              <div>
                <Link
                  href={`/${article.section}`}
                  className={`kicker${article.breaking ? " breaking-desk" : ""}`}
                >
                  {article.sectionName}
                </Link>
                <h3><Link href={`/article/${article.slug}`}>{article.title}</Link></h3>
                <Meta article={article} />
              </div>
            </>
          );
          return staggered
            ? <StaggerItem as="article" className="top-row news-article-card" key={article.slug} index={index} delay={animation.staggerDelay}>{row}</StaggerItem>
            : <article key={article.slug} className="top-row news-article-card">{row}</article>;
        });
        if (staggered) {
          return (
            <StaggerContainer
              key={block.id}
              as="aside"
              id="longform"
              className="front-top"
              enabled={!frontTypes.has(block.homepageBlockType ?? "")}
              duration={animation.duration}
              style={frontStyle(block)}
              {...compassDataProps(block)}
            >
              <h2 className="rule-heading">{block.title}</h2>
              {topFeature && (
                <StaggerItem index={0} delay={animation.staggerDelay}>
                  <ArticleCard article={topFeature} highlightBreakingDesk={topFeature.breaking} />
                </StaggerItem>
              )}
              {topRows}
            </StaggerContainer>
          );
        }
        return (
          <aside key={block.id} {...compassAttributes(block)} id="longform" className="front-top" style={frontStyle(block)}>
            <h2 className="rule-heading">{block.title}</h2>
            {topFeature && <ArticleCard article={topFeature} highlightBreakingDesk={topFeature.breaking} />}
            {topRows}
          </aside>
        );
      }
      case "following":
        if (!user) return null;
        const followingArticles =
          block.followingPresentation === "legacy"
            ? followingStrip
            : takeUnique(
                followingStrip,
                block.articleCount > 0 ? block.articleCount : Number.POSITIVE_INFINITY,
              );
        if (block.followingPresentation === "legacy") {
          if (!meetsMinimum(block, followingArticles.length)) return null;
          if (!followingArticles.length && block.hideEmptyBlocks !== false) return null;
        }
        return (
          block.followingPresentation === "legacy" ? (
            <section key={block.id} className="band following-band">
              <div className="across-head"><h2>{block.title}</h2><span className="across-rule" aria-hidden="true" />
                <Link href="/feed" className="across-more">View all →</Link></div>
              {followingArticles.length
                ? acrossGrid(followingArticles)
                : <p className="side-note">Follow desks or authors to see their latest stories here.</p>}
            </section>
          ) : (
            <FollowingHomeSection
              key={`${block.id}:${user?.id ?? "guest"}`}
              title={block.title}
              initialArticles={followingArticles.slice(0, Math.min(Math.max(block.articleCount || 5, 1), 5))}
              initialSavedSlugs={homeSavedSlugs}
              signedIn={Boolean(user)}
              hasFollows={Boolean(followed && (followed.desks.length || followed.authors.length))}
              hasDesks={Boolean(followed?.desks.length)}
              hasAuthors={Boolean(followed?.authors.length)}
              showFilters={block.followingFilters !== false}
              showReasons={block.followingReasons !== false}
              showFeatured={block.followingFeatured !== false}
              articleCount={Math.min(Math.max(block.articleCount || 5, 1), 5)}
            />
          )
        );
      case "across-desks":
        if (!meetsMinimum(block, across.length)) return null;
        if (!across.length && block.hideEmptyBlocks !== false) return null;
        return (
          <section key={block.id} className="band across-band">
            <div className="across-head"><h2>{block.title}</h2><span className="across-rule" aria-hidden="true" />
              <Link href="/archive" className="across-more">Full front page →</Link></div>
            {across.length
              ? acrossGrid(across)
              : <p className="side-note">No stories available yet.</p>}
          </section>
        );
      case "news-this-week":
        if (!meetsMinimum(block, home.week.length)) return null;
        if (!home.week.length && block.hideEmptyBlocks !== false) return null;
        return (
          <ArchiveSection
            key={block.id}
            initial={uniqueLimited(block, home.week)}
            staggered={staggered}
            duration={animation.duration}
            staggerDelay={animation.staggerDelay}
          />
        );
      case "desk-collections": {
        const desks = deskCollections[block.id] ?? [];
        if (!meetsMinimum(block, desks.reduce((count, desk) => count + 1 + desk.list.length, 0))) return null;
        if (block.layout !== "adaptive") {
          return (
            <div key={block.id} className="home-desk-collections">
              {desks.map(({ section, feature, list }) => {
                const deskArticles = takeUnique([feature, ...list]);
                if (!deskArticles.length) return null;
                return (
                <section
                  key={section.slug}
                  id={section.slug}
                  className="desk"
                  data-news-compass-section=""
                  data-news-compass-label={section.name}
                  data-news-compass-order={block.displayOrder}
                >
                  <div className="section-head">
                    <h2>{section.name}</h2>
                    <Link href={`/${section.slug}`} className="more">
                      More {section.name.toLowerCase()} →
                    </Link>
                  </div>
                  <ArticleLayoutRenderer
                    layout={block.layout}
                    articles={deskArticles}
                    signedIn={Boolean(user)}
                    adaptiveFallback={block.adaptiveFallback}
                  />
                </section>
                );
              })}
            </div>
          );
        }
        return (
          <div key={block.id} className="home-desk-collections">
            <StaggerContainer
              className="desks"
              enabled={staggered}
              duration={animation.duration}
            >
              {desks.map(({ section, feature, list }, index) => {
                const deskArticles = takeUnique([feature, ...list]);
                const [deskFeature, ...deskList] = deskArticles;
                if (!deskFeature) return null;
                const content = (
                  <>
                    <div className="section-head"><h2>{section.name}</h2><Link href={`/${section.slug}`} className="more">More {section.name.toLowerCase()} →</Link></div>
                    <div className="desk-grid">
                      <article className="card desk-feature news-article-card">
                        <Link href={`/article/${deskFeature.slug}`} className="card-image" tabIndex={-1} aria-hidden="true"><ArticleImage article={deskFeature} /></Link>
                        <div className="card-body news-article-copy"><span className="kicker news-article-kicker">{deskFeature.city}</span><h3 className="news-article-title"><Link href={`/article/${deskFeature.slug}`}>{deskFeature.title}</Link></h3>
                          <p className="dek news-card-excerpt">{deskFeature.dek}</p><Meta article={deskFeature} /></div>
                      </article>
                      <ul className="desk-list">{deskList.map((article) => (
                        <li key={article.slug} className="card news-article-card">
                          <Link href={`/article/${article.slug}`} className="card-image" tabIndex={-1} aria-hidden="true"><ArticleImage article={article} /></Link>
                          <div className="news-article-copy"><span className="kicker muted news-article-kicker">{article.city}</span><h3 className="news-article-title"><Link href={`/article/${article.slug}`}>{article.title}</Link></h3></div>
                        </li>
                      ))}</ul>
                    </div>
                  </>
                );
                return (
                  <Fragment key={section.slug}>
                    {index === Math.floor(desks.length / 2) && desks.length > 1 && <AdSlot placement="home-in-feed" />}
                    {staggered ? (
                      <StaggerItem
                        as="section"
                        id={section.slug}
                        className="desk"
                        index={index}
                        delay={animation.staggerDelay}
                        dataCompassSection=""
                        dataCompassLabel={section.name}
                        dataCompassOrder={block.displayOrder}
                      >
                        {content}
                      </StaggerItem>
                    ) : (
                      <section
                        id={section.slug}
                        className="desk"
                        data-news-compass-section=""
                        data-news-compass-label={section.name}
                        data-news-compass-order={block.displayOrder}
                      >
                        {content}
                      </section>
                    )}
                  </Fragment>
                );
              })}
            </StaggerContainer>
          </div>
        );
      }
      case "most-read":
        if (!meetsMinimum(block, mostRead.length)) return null;
        return (
          <section key={block.id} className="side-block most-read-panel">
            <h2 className="rule-heading most-read-heading">{block.title}</h2>
            {staggered ? (
              <StaggerContainer as="ol" className="trend most-read-list" duration={animation.duration}>
                {uniqueLimited(block, mostRead).map((article, index) => (
                  <StaggerItem as="li" key={article.slug} index={index} delay={animation.staggerDelay}>
                    <span className="rank">{String(index + 1).padStart(2, "0")}</span><div>
                      <Link href={`/${article.section}`} className="kicker">{article.subsectionName ?? article.sectionName}</Link>
                      <h3><Link href={`/article/${article.slug}`}>{article.seoTitle ?? article.title}</Link></h3>
                      <Meta article={article} /></div>
                  </StaggerItem>
                ))}
              </StaggerContainer>
            ) : (
              <ol className="trend most-read-list">{uniqueLimited(block, mostRead).map((article, index) => (
                <li key={article.slug}><span className="rank">{String(index + 1).padStart(2, "0")}</span><div>
                  <Link href={`/${article.section}`} className="kicker">{article.subsectionName ?? article.sectionName}</Link>
                  <h3><Link href={`/article/${article.slug}`}>{article.seoTitle ?? article.title}</Link></h3>
                  <Meta article={article} /></div>
              </li>
              ))}</ol>
            )}
          </section>
        );
      case "markets":
        return (
          <section key={block.id} className="side-block markets-panel">
            <h2 className="markets-heading">{block.title}</h2>
            <ul className="markets">
              {markets.map((market) => (
                <li key={market.name}>
                  <Link href={`/markets/${marketSlug(market.name)}`}>{market.name}</Link>
                  <span className="market-value">{market.value}</span>
                  {market.change == null ? (
                    <span className="market-change">—</span>
                  ) : (
                    <span className={`market-change ${market.change >= 0 ? "up" : "down"}`}>
                      <span className="market-direction" aria-hidden="true">
                        {market.change >= 0 ? "▲" : "▼"}
                      </span>
                      <span>{Math.abs(market.change).toFixed(2)}%</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <p className="markets-footer">
              {markets.some((market) => market.stale)
                ? "Delayed data · showing last available quotes."
                : "Latest available quotes."}
            </p>
          </section>
        );
      case "morning-briefing":
        return (
          <section key={block.id} className="side-block home-newsletter-card">
            <h2 className="home-newsletter-title">{block.title}</h2>
            <div className="home-newsletter-content">
              <svg
                className="home-newsletter-icon"
                viewBox="0 0 32 32"
                width="42"
                height="42"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M8.2 24h14a6 6 0 0 0 .3-12 8 8 0 0 0-15-1.5A6.2 6.2 0 0 0 8.2 24Z" />
                <path d="M16 3v2.5M7 6.5l1.8 1.8M25 6.5l-1.8 1.8" />
              </svg>
              <div>
                <p className="home-newsletter-description">
                  Five essential stories, markets at a glance, and one piece worth your full
                  attention — in your inbox before 7am.
                </p>
                <Link href="#subscribe" className="home-newsletter-cta">
                  Sign up free →
                </Link>
              </div>
            </div>
          </section>
        );
      case "web-stories": {
        const stories = home.webStories.slice(0, block.articleCount || 6);
        if (
          (stories.length < 4 && user?.role !== "admin") ||
          (!stories.length && block.hideEmptyBlocks !== false)
        ) return null;
        return (
          <section key={block.id} className="home-web-stories">
            <div className="section-head">
              <h2>{block.title}</h2>
              <Link href="/web-stories" className="more">All Web Stories →</Link>
            </div>
            {stories.length ? (
              <div className={`web-story-grid ${block.webStoriesLayout === "grid" ? "grid-layout" : "story-horizontal"}`}>
                {stories.map((story) => (
                  <Link key={story.id} href={`/web-stories/${story.slug}`} className="home-web-story-card">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={story.posters.portrait} alt="" loading="lazy" />
                    <span><small>{story.deskSlug}</small><strong>{story.title}</strong></span>
                  </Link>
                ))}
              </div>
            ) : <p className="side-note">No Web Stories have been published yet.</p>}
          </section>
        );
      }
      default:
        return null;
    }
  };

  const primaryBlocks = blocks.filter((block) => frontTypes.has(block.homepageBlockType ?? ""));
  const remainingBlocks = blocks.filter((block) => !frontTypes.has(block.homepageBlockType ?? ""));
  const hasBriefs = primaryBlocks.some((block) => block.enabled && block.homepageBlockType === "latest-news") && briefs.length > 0;
  const hasTop = primaryBlocks.some((block) => block.enabled && block.homepageBlockType === "more-top-stories") && top.length > 0;
  const renderConfiguredBlock = (block: LayoutBlock) => {
    const content = renderHomeBlock(block);
    if (!content) return null;
    const animation = blockAnimation(block);
    const staggered = usesStaggeredAnimation(block);
    const blockStyle = {
      order: block.displayOrder,
      ...(block.descriptionLineClamp ? { "--ed-description-lines": block.descriptionLineClamp } : {}),
    } as CSSProperties;
    return (
      <ScrollReveal
        key={block.id}
        as="div"
        className={[
          "ed-block",
          block.sectionBackground && `bg-${block.sectionBackground}`,
          block.sectionSpacing && `space-${block.sectionSpacing}`,
          block.deviceVisibility && `visible-${block.deviceVisibility}`,
          block.imageAspectRatio !== "auto" &&
            `ratio-${(block.imageAspectRatio ?? "16/9").replace("/", "-")}`,
        ].filter(Boolean).join(" ")}
        enabled={
          animation.enabled &&
          animation.type !== "none" &&
          !staggered &&
          !frontTypes.has(block.homepageBlockType ?? "")
        }
        type={animation.type === "fade-in" ? "fade-in" : "fade-up"}
        duration={animation.duration}
        style={blockStyle}
        dataDescription={block.showDescription === false ? "hidden" : "shown"}
        dataAuthor={block.showAuthor === false ? "hidden" : "shown"}
        dataReadingTime={block.showReadingTime === false ? "hidden" : "shown"}
        {...(frontTypes.has(block.homepageBlockType ?? "") ||
        block.homepageBlockType === "desk-collections"
          ? {}
          : compassComponentProps(block))}
      >
        {content}
      </ScrollReveal>
    );
  };

  const renderedPrimaryBlocks = primaryBlocks.map(renderConfiguredBlock);
  const editorsPicksArticles = picks?.enabled ? takeUnique(picks.articles) : [];
  const renderedRemainingBlocks = new Map(
    remainingBlocks.map((block) => [block, renderConfiguredBlock(block)] as const),
  );
  const deskCollectionBlocks = remainingBlocks.filter(
    (block) =>
      block.homepageBlockType === "desk-collections" &&
      renderedRemainingBlocks.get(block),
  );
  const visibleSidebarBlocks = remainingBlocks.filter(
    (block) =>
      block.homepageBlockType &&
      HOME_SIDEBAR_BLOCKS.has(block.homepageBlockType) &&
      renderedRemainingBlocks.get(block),
  );
  const homeSidebarLayoutBlocks = new Set<LayoutBlock>();
  if (
    deskCollectionBlocks.length > 0 &&
    visibleSidebarBlocks.length > 0
  ) {
    deskCollectionBlocks.forEach((block) => homeSidebarLayoutBlocks.add(block));
    visibleSidebarBlocks.forEach((block) => homeSidebarLayoutBlocks.add(block));
  }
  const homeSidebarLayoutAnchor = remainingBlocks.find((block) =>
    homeSidebarLayoutBlocks.has(block),
  );
  const homeSidebarLayoutOrder =
    homeSidebarLayoutBlocks.size > 0
      ? Math.min(...[...homeSidebarLayoutBlocks].map((block) => block.displayOrder))
      : undefined;
  const [opinionLead, ...columns] = takeUnique(opinion);
  const pictureArticles = takeUnique(pictures);

  return (
    <div className="home">
      {user?.role === "admin" && <AdminLayoutDots blocks={blocks} />}
      <div className="home-front-stage" style={{ order: primaryBlocks.length ? Math.min(...primaryBlocks.map((block) => block.displayOrder)) : 1 }}>
        <section className={`front${hasBriefs ? "" : " no-briefs"}${hasTop ? "" : " no-top"}`}>
          {renderedPrimaryBlocks}
        </section>
        <AdSlot placement="home-leaderboard" />
        {editorsPicksArticles.length > 0 && <EditorsPicks articles={editorsPicksArticles} />}
      </div>
      {remainingBlocks.map((block) => {
        if (
          homeSidebarLayoutBlocks.size > 0 &&
          block === homeSidebarLayoutAnchor &&
          deskCollectionBlocks.length > 0
        ) {
          return (
            <div
              key="home-desk-sidebar-layout"
              className="interior home-interior"
              style={{ order: homeSidebarLayoutOrder }}
            >
              <div className="home-desk-column">
                {deskCollectionBlocks.map((deskBlock) =>
                  renderedRemainingBlocks.get(deskBlock),
                )}
              </div>
              <aside className="sidebar home-sidebar" aria-label="More stories">
                {visibleSidebarBlocks.map((sidebarBlock) =>
                  renderedRemainingBlocks.get(sidebarBlock),
                )}
              </aside>
            </div>
          );
        }
        if (homeSidebarLayoutBlocks.has(block)) return null;
        return renderedRemainingBlocks.get(block);
      })}

      {opinionLead && (
        <div className="home-fixed-block" style={{ order: 100 }}>
        <section id="opinion" className="band dark">
          <div className="section-head">
            <h2>Opinion &amp; ideas</h2>
            <Link href="/opinion" className="more">
              All columns →
            </Link>
          </div>
          <div className="op-grid">
            <article className="op-lead news-article-card news-article-lead">
              <Link
                href={`/article/${opinionLead.slug}`}
                className="card-image"
                tabIndex={-1}
                aria-hidden="true"
              >
                <ArticleImage article={opinionLead} />
              </Link>
              <p className="op-lead-kicker">The Opinion Desk</p>
              <h3>
                <Link href={`/article/${opinionLead.slug}`}>{opinionLead.title}</Link>
              </h3>
              <p className="news-card-excerpt">{opinionLead.dek}</p>
              <Meta article={opinionLead} />
            </article>
            <div className="op-list">
              {columns.map((article) => (
                <article key={article.slug} className="op-card news-article-card">
                  <div className="news-article-copy">
                    <Columnist article={article} />
                    <h3 className="news-article-title">
                      <Link href={`/article/${article.slug}`}>{article.title}</Link>
                    </h3>
                    <p className="news-card-excerpt">{article.dek}</p>
                    <Meta article={article} />
                  </div>
                  <Link href={`/article/${article.slug}`} className="card-image" tabIndex={-1} aria-hidden="true">
                    <ArticleImage article={article} sizes="112px" />
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
        </div>
      )}

      {pictureArticles.length > 0 && (
        <div className="home-fixed-block" style={{ order: 101 }}>
        <section id="in-pictures" className="section-block">
          <div className="section-head picture-section-head">
            <h2>In pictures</h2>
            <span className="picture-head-rule" aria-hidden="true" />
            <Link href="/in-pictures" className="more">
              Photo desk →
            </Link>
          </div>
          <div className="gallery">
            {pictureArticles.map((article) => (
              <Link key={article.slug} href={`/article/${article.slug}`}>
                <ArticleImage article={article} />
                <span className="caption">
                  <span>{article.city}</span>
                  {article.title}
                </span>
              </Link>
            ))}
          </div>
        </section>
        </div>
      )}

      <SectionNavigator />
    </div>
  );
}

export default function Home() {
  const siteLd = {
    "@context": "https://schema.org",
    "@graph": [
      publisherJsonLd(),
      {
        "@type": "WebSite",
        "@id": `${canonical("/")}#website`,
        url: canonical("/"),
        name: SITE_NAME,
        publisher: { "@id": `${canonical("/")}#organization` },
        inLanguage: "en-IN",
      },
    ],
  };
  return (
    <>
      <JsonLd data={siteLd} />
      <Suspense fallback={<PageSkeleton />}>
        <HomeContent />
      </Suspense>
    </>
  );
}
