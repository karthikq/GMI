import { notFound } from "next/navigation";
import Link from "next/link";
import JsonLd from "@/components/JsonLd";
import SectionListing from "@/components/SectionListing";
import { Offline } from "@/components/States";
import { getSavedSlugs, getSectionBundle, getSectionTree } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { canonical } from "@/lib/seo";
import { fetchLayoutConfig } from "@/lib/queries";
import { listWebStories } from "@/lib/webStories";
import SportsNav from "@/components/sports/SportsNav";
import LiveScoresStrip from "@/components/sports/LiveScoresStrip";

// Kept for the markets/[slug] fallback that sizes its feed the same way.
export const CATEGORY_PAGE_SIZE = 25;

// Shared body of /[section]/[subsection] and the markets/[slug] fallback —
// resolves the category pair, then renders the configured block program
// scoped to the subsection.
export default async function SubsectionPage({
  sectionSlug,
  subsectionSlug,
  page,
}: {
  sectionSlug: string;
  subsectionSlug: string;
  page: number;
}) {
  const [tree, bundle, user, layout] = await Promise.all([
    getSectionTree(),
    getSectionBundle({ sectionSlug, subsectionSlug, page }),
    getSessionUser(),
    sectionSlug === "sports"
      ? fetchLayoutConfig(sectionSlug, subsectionSlug)
      : Promise.resolve(null),
  ]);
  if (!tree) return <Offline />;
  const section = tree.find((item) => item.slug === sectionSlug);
  const subsection = section?.children?.find((item) => item.slug === subsectionSlug);
  if (!section || !subsection) notFound();
  if (!bundle) return <Offline />;
  const stories = await listWebStories({
    publicOnly: true,
    desk: sectionSlug,
    subsectionId: subsection.id,
    limit: 6,
    sort: "featured",
  });
  const slugs = [
    ...bundle.blocks.flatMap((block) => block.articles.map((article) => article.slug)),
    ...(bundle.feed?.articles.map((article) => article.slug) ?? []),
  ];
  const saved = user ? await getSavedSlugs(user.id, slugs) : null;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `${subsection.name} — ${section.name}`,
        description: subsection.seoDescription ?? subsection.blurb,
        url: canonical(`/${section.slug}/${subsection.slug}`),
        isPartOf: { "@type": "WebSite", url: canonical("/") },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: canonical("/") },
          {
            "@type": "ListItem",
            position: 2,
            name: section.name,
            item: canonical(`/${section.slug}`),
          },
          {
            "@type": "ListItem",
            position: 3,
            name: subsection.name,
            item: canonical(`/${section.slug}/${subsection.slug}`),
          },
        ],
      },
    ],
  };
  return (
    <>
      <JsonLd data={jsonLd} />
      {sectionSlug === "sports" && (
        <>
          <header className="sports-page-head sports-subpage-head">
            <div>
              <p className="kicker">Good Morning Indian · Sports</p>
              <h1>{subsection.name}</h1>
              <p>{subsection.seoDescription ?? subsection.blurb ?? `Latest ${subsection.name} news and analysis.`}</p>
            </div>
          </header>
          <SportsNav subsections={section.children ?? []} active={subsection.slug} />
          <LiveScoresStrip activeSport={subsection.slug} />
        </>
      )}
      <SectionListing
      section={section}
      subsection={subsection}
      items={section.children ?? []}
      bundle={bundle}
      page={page}
      signedIn={Boolean(user)}
      savedSlugs={new Set(saved ?? [])}
      sportsHeroBanner={layout?.heroBanner}
    />
    {stories.stories.length > 0 && (
      <section className="container home-web-stories" aria-label={`Web Stories about ${subsection.name}`}>
        <div className="section-head">
          <h2>Web Stories about {subsection.name}</h2>
          <Link href="/web-stories" className="more">All Web Stories →</Link>
        </div>
        <div className="web-story-grid story-horizontal">
          {stories.stories.map((story) => (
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
