import Link from "next/link";
import { Fragment, Suspense } from "react";
import AdSlot from "@/components/AdSlot";
import ArticleCard, { ArticleImage, Meta } from "@/components/ArticleCard";
import EditorsPicks from "@/components/EditorsPicks";
import JsonLd from "@/components/JsonLd";
import { Empty, Offline, PageSkeleton } from "@/components/States";
import ArchiveSection from "@/components/ArchiveSection";
import { getArticles, getEditorsPicks, getHome, type Article } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { followingFeed, myFollows } from "@/lib/follows";
import { marketSlug } from "@/lib/markets";
import { canonical, pageMeta, publisherJsonLd, SITE_NAME } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Good Morning Indian — World, business and culture news",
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

function Columnist({ article }: { article: Article }) {
  return (
    <div className="columnist">
      <span className="avatar" aria-hidden="true">
        {initials(article.author)}
      </span>
      <div>
        <strong>{article.author}</strong>
        <span>Columnist · {article.city}</span>
      </div>
    </div>
  );
}

async function HomeContent() {
  const [home, archive, picks, user] = await Promise.all([
    getHome(),
    getArticles({ newerThanDays: 7, limit: 4 }),
    getEditorsPicks(),
    getSessionUser(),
  ]);
  if (!home) return <Offline />;
  const { lead, briefs, briefsFallback, top, across, desks, mostRead, markets, opinion, pictures } = home;
  if (!lead) return <Empty />;

  // "From your following" — only for signed-in readers who follow something.
  const followed = user ? await myFollows(user.id) : null;
  const followingStrip =
    followed && (followed.desks.length || followed.authors.length)
      ? (await followingFeed(user!.id, { pageSize: 6 })).articles
      : [];
  const [topFeature, ...topRest] = top;
  const [opinionLead, ...columns] = opinion;
  const showBriefs = briefs.length > 0;
  const showTop = top.length > 0;
  // Editorial display headline where one exists; the stored title stays the
  // canonical fallback and is never overwritten.
  const leadTitle = lead.seoTitle?.trim() || lead.title;
  const leadLocation = lead.locations?.[0]?.trim() || lead.city.trim();

  return (
    <div className="home">
      <section
        className={`front${showBriefs ? "" : " no-briefs"}${showTop ? "" : " no-top"}`}
      >
        {showBriefs && (
          <aside className="front-briefs">
            <h2 className="rule-heading">{briefsFallback ? "Latest news" : "World in brief"}</h2>
            {briefs.map((article) => (
              <article key={article.slug} className="brief">
                <h3>
                  <Link href={`/article/${article.slug}`}>{article.title}</Link>
                </h3>
                <p className="meta">
                  <span>{article.publishedTime}</span>
                  <span>{article.readMinutes} min read</span>
                </p>
              </article>
            ))}
            <Link href={briefsFallback ? "/latest" : "/world"} className="more">
              {briefsFallback ? "Latest stories →" : "All world stories →"}
            </Link>
          </aside>
        )}

        <article className="lead">
          <Link href={`/article/${lead.slug}`} className="card-image" tabIndex={-1} aria-hidden="true">
            <ArticleImage article={lead} />
          </Link>
          <Link href={`/${lead.section}`} className="kicker">
            {lead.sectionName}
            {leadLocation ? ` · ${leadLocation}` : ""}
          </Link>
          <h1>
            <Link href={`/article/${lead.slug}`}>{leadTitle}</Link>
          </h1>
          <p className="dek">{lead.dek}</p>
          <Meta article={lead} />
        </article>

        {showTop && (
          <aside id="longform" className="front-top">
            <h2 className="rule-heading">More top stories</h2>
            {topFeature && <ArticleCard article={topFeature} />}
            {topRest.map((article) => (
              <article key={article.slug} className="top-row">
                <Link
                  href={`/article/${article.slug}`}
                  className="top-thumb"
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  <ArticleImage article={article} />
                </Link>
                <div>
                  <Link href={`/${article.section}`} className="kicker">
                    {article.sectionName}
                  </Link>
                  <h3>
                    <Link href={`/article/${article.slug}`}>{article.title}</Link>
                  </h3>
                  <p className="meta">
                    <span>{article.ago}</span>
                    <span>{article.readMinutes} min read</span>
                  </p>
                </div>
              </article>
            ))}
          </aside>
        )}
      </section>

      <AdSlot placement="home-leaderboard" />

      {picks?.enabled && <EditorsPicks articles={picks.articles} />}

      {followingStrip.length > 0 && (
        <section className="band following-band">
          <div className="across-head">
            <h2>From your following</h2>
            <span className="across-rule" aria-hidden="true" />
            <Link href="/feed" className="across-more">
              View all →
            </Link>
          </div>
          <div className="across-grid">
            {followingStrip.map((article) => (
              <ArticleCard key={article.slug} article={article} variant="across" />
            ))}
          </div>
        </section>
      )}

      {across.length > 0 && (
        <section className="band across-band">
          <div className="across-head">
            <h2>Across the desks</h2>
            <span className="across-rule" aria-hidden="true" />
            <Link href="/archive" className="across-more">
              Full front page →
            </Link>
          </div>
          <div className="across-grid">
            {across.map((article) => (
              <ArticleCard key={article.slug} article={article} variant="across" />
            ))}
          </div>
        </section>
      )}

      <ArchiveSection initial={archive?.articles ?? []} />

      <div className="interior">
        <div className="desks">
          {desks.map(({ section, feature, list }, index) => (
            <Fragment key={section.slug}>
              {index === Math.floor(desks.length / 2) && desks.length > 1 && (
                <AdSlot placement="home-in-feed" />
              )}
              <section id={section.slug} className="desk">
                <div className="section-head">
                  <h2>{section.name}</h2>
                  <Link href={`/${section.slug}`} className="more">
                    More {section.name.toLowerCase()} →
                  </Link>
                </div>
                <div className="desk-grid">
                  <article className="card desk-feature">
                    <Link
                      href={`/article/${feature.slug}`}
                      className="card-image"
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      <ArticleImage article={feature} />
                    </Link>
                    <div className="card-body">
                      <span className="kicker">{feature.city}</span>
                      <h3>
                        <Link href={`/article/${feature.slug}`}>{feature.title}</Link>
                      </h3>
                      <p className="dek">{feature.dek}</p>
                      <Meta article={feature} />
                    </div>
                  </article>
                  <ul className="desk-list">
                    {list.map((article) => (
                      <li key={article.slug} className="card">
                        <Link
                          href={`/article/${article.slug}`}
                          className="card-image"
                          tabIndex={-1}
                          aria-hidden="true"
                        >
                          <ArticleImage article={article} />
                        </Link>
                        <div>
                          <span className="kicker muted">{article.city}</span>
                          <h3>
                            <Link href={`/article/${article.slug}`}>{article.title}</Link>
                          </h3>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </Fragment>
          ))}
        </div>

        <aside className="sidebar">
          <section className="side-block">
            <h2 className="rule-heading">Most read</h2>
            <ol className="trend">
              {mostRead.map((article, index) => (
                <li key={article.slug}>
                  <span className="rank">{index + 1}</span>
                  <div>
                    <h3>
                      <Link href={`/article/${article.slug}`}>{article.title}</Link>
                    </h3>
                    <span className="kicker muted">
                      {article.sectionName} · {article.readMinutes} min
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="side-block">
            <h2 className="rule-heading">Markets</h2>
            <ul className="markets">
              {markets.map((market) => (
                <li key={market.name}>
                  <Link href={`/markets/${marketSlug(market.name)}`}>{market.name}</Link>
                  <span className="market-value">{market.value}</span>
                  {market.change == null ? (
                    <span className="market-change">—</span>
                  ) : (
                    <span className={market.change >= 0 ? "market-change up" : "market-change down"}>
                      {market.change >= 0 ? "▲" : "▼"} {Math.abs(market.change).toFixed(2)}%
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <p className="side-note">
              {markets.some((m) => m.stale)
                ? "Delayed data — showing last available quotes."
                : "Latest available quotes."}
            </p>
          </section>

          <section className="side-block promo">
            <h2 className="rule-heading">The morning briefing</h2>
            <p>Five stories that matter, in your inbox before 7am.</p>
            <a href="#subscribe" className="more">
              Sign up free →
            </a>
          </section>
        </aside>
      </div>

      {opinionLead && (
        <section id="opinion" className="band dark">
          <div className="section-head">
            <h2>Opinion &amp; ideas</h2>
            <Link href="/opinion" className="more">
              All columns →
            </Link>
          </div>
          <div className="op-grid">
            <article className="op-lead">
              <Link
                href={`/article/${opinionLead.slug}`}
                className="card-image"
                tabIndex={-1}
                aria-hidden="true"
              >
                <ArticleImage article={opinionLead} />
              </Link>
              <h3>
                <Link href={`/article/${opinionLead.slug}`}>{opinionLead.title}</Link>
              </h3>
              <p>{opinionLead.dek}</p>
              <Columnist article={opinionLead} />
            </article>
            {columns.map((article) => (
              <article key={article.slug} className="op-card">
                <Columnist article={article} />
                <h3>
                  <Link href={`/article/${article.slug}`}>{article.title}</Link>
                </h3>
                <p>{article.dek}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {pictures.length > 0 && (
        <section id="in-pictures" className="section-block">
          <div className="section-head">
            <h2>In pictures</h2>
            <Link href="/in-pictures" className="more">
              Photo desk →
            </Link>
          </div>
          <div className="gallery">
            {pictures.map((article) => (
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
      )}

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
