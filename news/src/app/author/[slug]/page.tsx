import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import ArticleCard from "@/components/ArticleCard";
import AvatarImg from "@/components/AvatarImg";
import FollowButton from "@/components/FollowButton";
import JsonLd from "@/components/JsonLd";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { authorFollowerCounts, getFollowStatuses } from "@/lib/follows";
import type { AuthorProfile, AuthorSort } from "@/lib/queries";
import { fetchAuthorPage } from "@/lib/queries";
import { canonical, pageMeta } from "@/lib/seo";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; page?: string }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const data = await fetchAuthorPage(slug, { pageSize: 1 });
  if (!data) notFound();
  const { profile } = data;
  const description = (
    profile.bio ??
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
  });
}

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

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="au-stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function ArticleList({
  slug,
  sort,
  page,
}: {
  slug: string;
  sort: AuthorSort;
  page: number;
}) {
  return (
    <Suspense fallback={<PageSkeleton />} key={`${slug}-${sort}-${page}`}>
      <ArticleListInner slug={slug} sort={sort} page={page} />
    </Suspense>
  );
}

async function ArticleListInner({
  slug,
  sort,
  page,
}: {
  slug: string;
  sort: AuthorSort;
  page: number;
}) {
  const data = await fetchAuthorPage(slug, { page, sort });
  if (!data) notFound();
  const { articles, total, pages } = data;
  const tabParam = sort === "popular" ? "&tab=popular" : "";

  return (
    <>
      {articles.length > 0 && (
        <div className="au-grid">
          {articles.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      )}
      {!total && (
        <div className="nl-empty">
          <p>No published stories yet{sort === "popular" ? " to rank" : ""}.</p>
        </div>
      )}
      {pages > 1 && (
        <nav className="pager" aria-label="Pagination">
          {page > 1 ? (
            <Link href={`/author/${slug}?page=${page - 1}${tabParam}`} className="button outline">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="pager-info">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={`/author/${slug}?page=${page + 1}${tabParam}`} className="button outline">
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

async function AuthorBody({ slug, tab, page }: { slug: string; tab: string; page: number }) {
  const data = await fetchAuthorPage(slug, { page, sort: tab === "popular" ? "popular" : "latest" });
  if (!data) notFound();
  const { profile } = data;

  const user = await getSessionUser();
  const [statuses, counts] = await Promise.all([
    getFollowStatuses(user?.id, [{ targetType: "author", targetId: slug }]),
    authorFollowerCounts([slug]),
  ]);
  const followStatus = statuses.get(`author:${slug}`);
  const selfFollow = Boolean(user && profile.userId === user.id);
  const followers = counts.get(slug) ?? 0;

  const tabs = [
    { id: "latest", label: "Latest articles", href: `/author/${slug}` },
    { id: "popular", label: "Most popular", href: `/author/${slug}?tab=popular` },
    { id: "about", label: "About", href: `/author/${slug}?tab=about` },
  ];

  return (
    <>
      <PersonJsonLd profile={profile} slug={slug} />
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link> · <Link href="/author">Newsroom</Link> ·{" "}
        <span aria-current="page">{profile.name}</span>
      </nav>
      <header className="au-head">
        <div className="au-id">
          {profile.photo ? (
            <AvatarImg src={profile.photo} className="au-photo" alt={profile.name} />
          ) : (
            <span className="au-photo au-initials" aria-hidden="true">
              {initials(profile.name)}
            </span>
          )}
          <div className="au-id-main">
            <h1 className="au-name">{profile.name}</h1>
            <p className="au-role">
              {[profile.designation, profile.desk && `${profile.desk} desk`, profile.location]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {profile.email && (
              <a className="au-email" href={`mailto:${profile.email}`}>
                {profile.email}
              </a>
            )}
            {profile.followable && (
              <div className="au-follow">
                <FollowButton
                  targetType="author"
                  targetId={slug}
                  signedIn={Boolean(user)}
                  returnTo={`/author/${slug}`}
                  initial={followStatus}
                  followerCount={followers}
                  selfFollow={selfFollow}
                />
              </div>
            )}
          </div>
        </div>
        {profile.bio && <p className="au-bio">{profile.bio}</p>}
        {profile.expertise.length > 0 && (
          <ul className="au-tags">
            {profile.expertise.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
        )}
        {profile.desks.length > 1 && (
          <p className="au-desks">
            Desks:{" "}
            {profile.desks.map((desk, index) => (
              <span key={desk.slug}>
                {index > 0 && " · "}
                <Link href={`/${desk.slug}`}>{desk.name}</Link>
              </span>
            ))}
          </p>
        )}
        <div className="au-stats">
          <Stat label={profile.articleCount === 1 ? "Published story" : "Published stories"} value={profile.articleCount} />
          {profile.followable && (
            <Stat label={followers === 1 ? "Follower" : "Followers"} value={followers.toLocaleString("en-IN")} />
          )}
          {profile.totalViews != null && (
            <Stat label="Article views" value={profile.totalViews.toLocaleString("en-IN")} />
          )}
          {profile.since != null && <Stat label="Writing since" value={profile.since} />}
        </div>
      </header>

      <nav className="nl-tabs au-tabs" aria-label="Author sections">
        {tabs.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={`nl-tab${tab === item.id || (item.id === "latest" && tab !== "popular" && tab !== "about") ? " active" : ""}`}
            aria-current={tab === item.id ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {tab === "about" ? (
        <div className="au-about">
          {profile.bio && (
            <section className="au-about-block">
              <h2>Biography</h2>
              <p>{profile.bio}</p>
            </section>
          )}
          {profile.experience && (
            <section className="au-about-block">
              <h2>Professional experience</h2>
              <p>{profile.experience}</p>
            </section>
          )}
          <div className="au-about-grid">
            {profile.expertise.length > 0 && (
              <section className="au-about-block">
                <h2>Areas of expertise</h2>
                <ul className="au-tags">
                  {profile.expertise.map((tag) => (
                    <li key={tag}>{tag}</li>
                  ))}
                </ul>
              </section>
            )}
            {profile.languages.length > 0 && (
              <section className="au-about-block">
                <h2>Languages</h2>
                <p>{profile.languages.join(", ")}</p>
              </section>
            )}
            {profile.email && (
              <section className="au-about-block">
                <h2>Contact</h2>
                <p>
                  <a className="au-email" href={`mailto:${profile.email}`}>
                    {profile.email}
                  </a>
                </p>
              </section>
            )}
          </div>
          {!profile.bio && !profile.experience && !profile.expertise.length && !profile.languages.length && !profile.email && (
            <div className="nl-empty">
              <p>No author details published yet.</p>
            </div>
          )}
        </div>
      ) : (
        <ArticleList slug={slug} sort={tab === "popular" ? "popular" : "latest"} page={page} />
      )}
    </>
  );
}

export default async function AuthorPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const tab = query.tab === "popular" || query.tab === "about" ? query.tab : "latest";
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  return (
    <div className="au-page">
      <Suspense fallback={<PageSkeleton />} key={`${slug}-${tab}-${page}`}>
        <AuthorBody slug={slug} tab={tab} page={page} />
      </Suspense>
    </div>
  );
}
