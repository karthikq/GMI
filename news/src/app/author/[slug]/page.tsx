import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ObjectId } from "mongodb";
import { Suspense } from "react";
import { ArticleImage, shortArticleAuthor } from "@/components/ArticleCard";
import AvatarImg from "@/components/AvatarImg";
import AuthorDashboard from "@/components/author/AuthorDashboard";
import FollowButton from "@/components/FollowButton";
import JsonLd from "@/components/JsonLd";
import SaveButton from "@/components/SaveButton";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { authorFollowerCounts, getFollowStatuses } from "@/lib/follows";
import { fetchAuthorPage, type AuthorProfile } from "@/lib/queries";
import type { Article } from "@/lib/api";
import { canonical, pageMeta } from "@/lib/seo";
import { cleanPublicBio } from "@/lib/byline";
import { qualifyingAuthorArticleCount } from "@/lib/seoQuality";
import {
  DEFAULT_BEAT_CONFIG,
  DEFAULT_BEAT_DATA,
  isAuthorBeat,
  normalizeBeatConfig,
  normalizeBeatData,
  type AuthorBeat,
  type BeatConfig,
  type BeatData,
} from "@/lib/authorBeats";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; page?: string; beat?: string; mode?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const [data, qualityCount] = await Promise.all([
    fetchAuthorPage(slug, { pageSize: 1 }),
    qualifyingAuthorArticleCount(slug),
  ]);
  if (!data) notFound();
  const { profile } = data;
  const bio = cleanPublicBio(profile.bio);
  const description = (
    bio ||
    `${profile.name}${profile.designation ? `, ${profile.designation}` : ""} — ${profile.articleCount} published stor${
      profile.articleCount === 1 ? "y" : "ies"
    } on Good Morning Indian.`
  ).slice(0, 160);
  return pageMeta({
    title: profile.name,
    description,
    path: `/author/${slug}${page > 1 ? `?page=${page}` : ""}`,
    type: "profile",
    image: profile.photo ?? null,
    noindex: qualityCount < 5,
  });
}

const BEAT_LABELS: Record<AuthorBeat, string> = {
  markets: "Markets",
  health: "Health & Science",
  sports: "Sports",
  "daily-news": "Daily News",
  politics: "Politics",
  technology: "Technology",
  entertainment: "Entertainment",
  general: "General",
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

function PersonJsonLd({ profile, slug }: { profile: AuthorProfile; slug: string }) {
  const profileUrl = canonical(`/author/${slug}`);
  const json = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": `${profileUrl}#profile`,
        url: profileUrl,
        mainEntity: { "@id": `${profileUrl}#person` },
      },
      {
        "@type": "Person",
        "@id": `${profileUrl}#person`,
        name: profile.name,
        url: profileUrl,
        ...(profile.photo ? { image: profile.photo } : {}),
        ...(profile.designation ? { jobTitle: profile.designation } : {}),
        ...(profile.email ? { email: `mailto:${profile.email}` } : {}),
        ...(cleanPublicBio(profile.bio) ? { description: cleanPublicBio(profile.bio) } : {}),
        worksFor: { "@type": "NewsMediaOrganization", name: "Good Morning Indian" },
        ...(profile.expertise.length ? { knowsAbout: profile.expertise } : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: canonical("/") },
          { "@type": "ListItem", position: 2, name: "Newsroom", item: canonical("/author") },
          { "@type": "ListItem", position: 3, name: profile.name, item: profileUrl },
        ],
      },
    ],
  };
  return <JsonLd data={json} />;
}

function AuthorHero({
  profile,
  beat,
  secondaryBeats,
  followers,
  isDashboardOwner,
  signedIn,
  selfFollow,
  followStatus,
  mode,
}: {
  profile: AuthorProfile;
  beat: AuthorBeat;
  secondaryBeats: string[];
  followers: number;
  isDashboardOwner: boolean;
  signedIn: boolean;
  selfFollow: boolean;
  followStatus?: { following: boolean; notifications: { inApp: boolean; push: boolean } };
  mode: "public" | "dashboard";
}) {
  const publicHref = `/author/${profile.slug}`;
  const dashboardHref = `${publicHref}?mode=dashboard`;
  return (
    <header className="au-head">
      <div className="au-hero-main">
        {profile.photo || profile.avatarSeed ? (
          <AvatarImg
            src={profile.photo}
            name={profile.name}
            avatarSeed={profile.avatarSeed}
            avatarStyle={profile.avatarStyle}
            className="au-photo"
            alt={profile.name}
          />
        ) : (
          <span className="au-photo au-initials" aria-hidden="true">
            {initials(profile.name)}
          </span>
        )}
        <div className="au-identity">
          <p className="au-eyebrow">Good Morning Indian · Newsroom</p>
          <h1 className="au-name">{profile.name}</h1>
          <div className="au-beat-follow-row">
            <div className="au-beats" aria-label="Author beats">
              <span className="au-beat-primary">{BEAT_LABELS[beat]}</span>
              {secondaryBeats.map((item) => {
                const label = isAuthorBeat(item) ? BEAT_LABELS[item] : item;
                return <span className="au-beat-tag" key={item}>{label}</span>;
              })}
              {profile.designation && <span className="au-beat-tag">{profile.designation}</span>}
            </div>
            {profile.followable && mode === "public" && (
              <div className="au-follow">
                <FollowButton
                  targetType="author"
                  targetId={profile.slug}
                  signedIn={signedIn}
                  returnTo={publicHref}
                  followerCount={followers}
                  selfFollow={selfFollow}
                  initial={followStatus}
                />
              </div>
            )}
          </div>
          {profile.bio && <p className="au-bio">{profile.bio}</p>}
        </div>
        {isDashboardOwner && (
          <nav className="au-mode-switch" aria-label="Author profile mode">
            <Link href={publicHref} aria-current={mode === "public" ? "page" : undefined}>
              Public Page
            </Link>
            <Link href={dashboardHref} aria-current={mode === "dashboard" ? "page" : undefined}>
              Journalist Dashboard
            </Link>
          </nav>
        )}
      </div>
      {profile.desks.length > 0 && (
        <p className="au-desks">
          <span>Reporting desks</span>
          {profile.desks.map((desk) => (
            <Link href={`/${desk.slug}`} key={desk.slug}>{desk.name}</Link>
          ))}
        </p>
      )}
      {profile.email && (
        <a className="au-email" href={`mailto:${profile.email}`}>Contact the newsroom</a>
      )}
      <dl className="au-stats">
        <div className="au-stat">
          <dt>Published stories</dt>
          <dd>{profile.articleCount.toLocaleString("en-IN")}</dd>
        </div>
        {profile.followable && (
          <div className="au-stat">
            <dt>Followers</dt>
            <dd>{followers.toLocaleString("en-IN")}</dd>
          </div>
        )}
        <div className="au-stat">
          <dt>Total views</dt>
          <dd>{(profile.totalViews ?? 0).toLocaleString("en-IN")}</dd>
        </div>
        <div className="au-stat">
          <dt>Active since</dt>
          <dd>{profile.since ?? "—"}</dd>
        </div>
      </dl>
    </header>
  );
}

function StoryCard({
  article,
  signedIn,
  saved,
  featured = false,
  beat,
}: {
  article: Article;
  signedIn: boolean;
  saved: boolean;
  featured?: boolean;
  beat: AuthorBeat;
}) {
  const contextualLabel =
    beat === "health"
      ? article.sources?.length
        ? "Sourced reporting"
        : "Health explainer"
      : beat === "sports"
        ? article.seriesName ?? article.tags?.[0]
        : undefined;
  return (
    <article className={`au-story news-article-card${featured ? " au-story-feature news-article-lead" : ""}`}>
      <Link href={`/article/${article.slug}`} className="au-story-image" tabIndex={-1} aria-hidden="true">
        <ArticleImage article={article} sizes={featured ? "(max-width: 800px) 100vw, 760px" : "(max-width: 700px) 100vw, 380px"} />
      </Link>
      <div className="au-story-body">
        <div className="au-story-kicker news-article-kicker">
          <Link href={`/${article.section}`}>{article.subsectionName ?? article.sectionName}</Link>
          {contextualLabel && <span>{contextualLabel}</span>}
        </div>
        <h2 className="news-article-title"><Link href={`/article/${article.slug}`}>{article.title}</Link></h2>
        {article.dek && <p className="au-story-dek news-card-excerpt">{article.dek}</p>}
        <div className="au-story-footer article-card-meta-row">
          <p className="au-story-meta article-card-meta" title={`By ${article.author} · ${article.ago} · ${article.readMinutes} min read`}>
            By {shortArticleAuthor(article.author)} · {article.ago} · {article.readMinutes} min read
          </p>
          <SaveButton slug={article.slug} section={article.section} initialSaved={saved} signedIn={signedIn} compact={!featured} />
        </div>
      </div>
    </article>
  );
}

function BeatRail({ beatConfig, beatData }: { beatConfig: BeatConfig; beatData: BeatData }) {
  const widgets = [
    beatConfig.showEquitiesWatch ? {
      id: "equities",
      title: "Equities Watch",
      content: beatData.trackedTickers.length ? (
        <ul className="au-ticker-list">
          {beatData.trackedTickers.map((ticker) => <li key={ticker}>{ticker}</li>)}
        </ul>
      ) : <p>Market coverage selected by the newsroom.</p>,
    } : null,
    beatConfig.showPolicyTracker ? {
      id: "policy",
      title: "Editorial Rigor & Policy Tracker",
      content: <p>Our reporting is reviewed against the newsroom’s sourcing and corrections standards.</p>,
    } : null,
    beatConfig.showSeriesHub ? {
      id: "series",
      title: "Series Hub",
      content: beatData.seriesTag ? (
        <Link href={`/search?q=${encodeURIComponent(beatData.seriesTag)}`}>{beatData.seriesTag} →</Link>
      ) : <p>Follow this reporter’s continuing coverage.</p>,
    } : null,
    beatConfig.showCityDesks ? {
      id: "cities",
      title: "Active City Desks",
      content: beatData.cityDesks.length ? (
        <ul className="au-city-list">
          {beatData.cityDesks.map((city) => <li key={city}>{city}</li>)}
        </ul>
      ) : <p>Local reporting desks.</p>,
    } : null,
  ].filter((widget): widget is Exclude<typeof widget, null> => widget !== null);

  if (!widgets.length) return null;
  return (
    <aside className="au-rail" aria-label="Author beat widgets">
      {widgets.map((widget) => (
        <section className="au-rail-card" key={widget.id}>
          <h2>{widget.title}</h2>
          {widget.content}
        </section>
      ))}
    </aside>
  );
}

function ArticleFeed({
  articles,
  signedIn,
  saved,
  beat,
  slug,
  page,
  pages,
  tab,
  selectedBeat,
  availableBeats,
}: {
  articles: Article[];
  signedIn: boolean;
  saved: Set<string>;
  beat: AuthorBeat;
  slug: string;
  page: number;
  pages: number;
  tab: "latest" | "popular";
  selectedBeat?: string;
  availableBeats: string[];
}) {
  const first = articles[0];
  const wire = beat === "daily-news";
  return (
    <>
      <nav className="au-filter-chips" aria-label="Filter stories by beat">
        <Link href={`/author/${slug}${tab === "popular" ? "?tab=popular" : ""}`} aria-current={!selectedBeat ? "true" : undefined}>All coverage</Link>
        {availableBeats.map((item) => {
          const params = new URLSearchParams();
          if (tab === "popular") params.set("tab", "popular");
          params.set("beat", item);
          return (
            <Link href={`/author/${slug}?${params}`} key={item} aria-current={selectedBeat === item ? "true" : undefined}>
              {BEAT_LABELS[item as AuthorBeat] ?? item}
            </Link>
          );
        })}
      </nav>
      {!articles.length ? (
        <div className="au-empty"><p>No published stories match this view yet.</p></div>
      ) : wire ? (
        <div className="au-wire-list">
          {articles.map((article) => (
            <article className="au-wire-row" key={article.slug}>
              <time dateTime={article.publishedAt}>{article.publishedTime}</time>
              <div>
                <p className="au-story-kicker"><Link href={`/${article.section}`}>{article.sectionName}</Link></p>
                <h2><Link href={`/article/${article.slug}`}>{article.title}</Link></h2>
                <p className="au-wire-meta">{article.city} · {article.readMinutes} min read · {article.ago}</p>
              </div>
              <SaveButton slug={article.slug} section={article.section} initialSaved={saved.has(article.slug)} signedIn={signedIn} compact />
            </article>
          ))}
        </div>
      ) : (
        <div className="au-feed-grid">
          {first && (
            <StoryCard article={first} signedIn={signedIn} saved={saved.has(first.slug)} featured beat={beat} />
          )}
          {articles.slice(1).map((article) => (
            <StoryCard key={article.slug} article={article} signedIn={signedIn} saved={saved.has(article.slug)} beat={beat} />
          ))}
        </div>
      )}
      {pages > 1 && (
        <nav className="au-pager" aria-label="Author story pages">
          {page > 1 ? <Link href={pageHref(slug, page - 1, tab, selectedBeat)}>← Newer stories</Link> : <span />}
          <span>Page {page} of {pages}</span>
          {page < pages ? <Link href={pageHref(slug, page + 1, tab, selectedBeat)}>Older stories →</Link> : <span />}
        </nav>
      )}
    </>
  );
}

function pageHref(slug: string, page: number, tab: string, beat?: string) {
  const params = new URLSearchParams({ page: String(page) });
  if (tab === "popular") params.set("tab", tab);
  if (beat) params.set("beat", beat);
  return `/author/${slug}?${params}`;
}

function About({ profile }: { profile: AuthorProfile }) {
  return (
    <div className="au-about">
      {profile.bio && <section><h2>Biography</h2><p>{profile.bio}</p></section>}
      {profile.experience && <section><h2>Professional experience</h2><p>{profile.experience}</p></section>}
      {profile.expertise.length > 0 && <section><h2>Areas of expertise</h2><p>{profile.expertise.join(" · ")}</p></section>}
      {profile.languages.length > 0 && <section><h2>Languages</h2><p>{profile.languages.join(", ")}</p></section>}
      {profile.email && <section><h2>Contact</h2><p><a href={`mailto:${profile.email}`}>{profile.email}</a></p></section>}
      {!profile.bio && !profile.experience && !profile.expertise.length && !profile.languages.length && !profile.email && (
        <div className="au-empty"><p>No author details published yet.</p></div>
      )}
    </div>
  );
}

async function AuthorContent({ params, searchParams }: Props) {
  const [{ slug: rawSlug }, query, user] = await Promise.all([params, searchParams, getSessionUser()]);
  const slug = rawSlug.toLowerCase();
  const selectedBeat = query.beat && isAuthorBeat(query.beat) ? query.beat : undefined;
  if (query.beat && !selectedBeat) notFound();
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const tab = query.tab === "popular" || query.tab === "about" ? query.tab : "latest";
  const result = await fetchAuthorPage(slug, {
    page,
    pageSize: 9,
    sort: tab === "popular" ? "popular" : "latest",
    beat: selectedBeat,
  });
  if (!result) notFound();
  const { profile, articles, pages } = result;
  await connect();
  const authorUser = profile.userId && ObjectId.isValid(profile.userId)
    ? await collections.users.findOne(
        { _id: new ObjectId(profile.userId) },
        { projection: { beat: 1, secondaryBeats: 1, beatConfig: 1, beatData: 1 } },
      )
    : null;
  const beat: AuthorBeat = isAuthorBeat(authorUser?.beat) ? authorUser.beat : "general";
  const secondaryBeats = Array.isArray(authorUser?.secondaryBeats)
    ? authorUser.secondaryBeats.filter((item): item is string => typeof item === "string")
    : [];
  const beatConfig = normalizeBeatConfig(authorUser?.beatConfig ?? DEFAULT_BEAT_CONFIG);
  const beatData = normalizeBeatData(authorUser?.beatData ?? DEFAULT_BEAT_DATA);
  const isDashboardOwner = Boolean(
    user && profile.userId && (user.id === profile.userId || user.role === "admin"),
  );
  const dashboardMode = query.mode === "dashboard" && isDashboardOwner;
  const [statuses, counts, savedBookmarks] = await Promise.all([
    getFollowStatuses(user?.id, [{ targetType: "author", targetId: slug }]),
    authorFollowerCounts([slug]),
    user && articles.length
      ? collections.bookmarks
          .find(
            { userId: new ObjectId(user.id), slug: { $in: articles.map((article) => article.slug) } },
            { projection: { slug: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
  ]);
  const followers = counts.get(slug) ?? 0;
  const saved = new Set(savedBookmarks.map((bookmark) => bookmark.slug));
  const followStatus = statuses.get(`author:${slug}`);
  const selfFollow = Boolean(user && profile.userId === user.id);
  const tabs = [
    { id: "latest", label: "Latest articles", href: `/author/${slug}` },
    { id: "popular", label: "Most popular", href: `/author/${slug}?tab=popular` },
    { id: "about", label: "About", href: `/author/${slug}?tab=about` },
  ];
  const availableBeats = [...new Set([beat, ...secondaryBeats])];

  return (
    <div className={`au-page${dashboardMode ? " au-dashboard-mode" : ""}${dashboardMode && user?.id === profile.userId ? " au-dashboard-owner-mode" : ""}`}>
      <PersonJsonLd profile={profile} slug={slug} />
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link> · <Link href="/author">Newsroom</Link> · <span aria-current="page">{profile.name}</span>
      </nav>
      <AuthorHero
        profile={profile}
        beat={beat}
        secondaryBeats={secondaryBeats}
        followers={followers}
        isDashboardOwner={isDashboardOwner}
        signedIn={Boolean(user)}
        selfFollow={selfFollow}
        followStatus={followStatus}
        mode={dashboardMode ? "dashboard" : "public"}
      />
      {dashboardMode ? (
        <AuthorDashboard
          slug={slug}
          initialBeatConfig={beatConfig}
        />
      ) : (
        <>
          <nav className="nl-tabs au-tabs" aria-label="Author sections">
            {tabs.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className={`nl-tab${tab === item.id || (item.id === "latest" && tab === "latest") ? " active" : ""}`}
                aria-current={tab === item.id ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          {tab === "about" ? (
            <About profile={profile} />
          ) : (
            <div className={`au-public-layout${Object.values(beatConfig).some(Boolean) ? "" : " no-rail"}`}>
              <div className="au-feed">
                <ArticleFeed
                  articles={articles}
                  signedIn={Boolean(user)}
                  saved={saved}
                  beat={beat}
                  slug={slug}
                  page={page}
                  pages={pages}
                  tab={tab}
                  selectedBeat={selectedBeat}
                  availableBeats={availableBeats}
                />
              </div>
              <BeatRail beatConfig={beatConfig} beatData={beatData} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AuthorPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AuthorContent {...props} />
    </Suspense>
  );
}
