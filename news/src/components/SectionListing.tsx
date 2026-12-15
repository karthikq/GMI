import Link from "next/link";
import AdSlot from "@/components/AdSlot";
import FollowButton from "@/components/FollowButton";
import SectionRenderer from "@/components/editorial/SectionRenderer";
import SubsectionNav from "@/components/SubsectionNav";
import SportsNav from "@/components/sports/SportsNav";
import type { Section } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getFollowStatuses } from "@/lib/follows";
import type { SectionBundle } from "@/lib/queries";

type Props = {
  section: Section;
  subsection?: Section;
  items: Section[];
  bundle: SectionBundle;
  page: number;
  signedIn?: boolean;
  savedSlugs?: ReadonlySet<string>;
  sportsHeroBanner?: string;
};

// BreadcrumbList structured data for the section/subsection page.
function BreadcrumbJsonLd({ section, subsection }: { section: Section; subsection?: Section }) {
  const base = process.env.SITE_URL ?? "http://localhost:3000";
  const items = [
    { "@type": "ListItem", position: 1, name: "Home", item: base },
    {
      "@type": "ListItem",
      position: 2,
      name: section.name,
      item: `${base}/${section.slug}`,
    },
  ];
  if (subsection) {
    items.push({
      "@type": "ListItem",
      position: 3,
      name: subsection.name,
      item: `${base}/${section.slug}/${subsection.slug}`,
    });
  }
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items }),
      }}
    />
  );
}

// The shared body of every section and subsection page: heading, the
// subsection strip, then the configured editorial block program.
export default async function SectionListing({
  section,
  subsection,
  items,
  bundle,
  page,
  signedIn,
  savedSlugs,
  sportsHeroBanner,
}: Props) {
  const current = subsection ?? section;
  const basePath = `/${section.slug}${subsection ? `/${subsection.slug}` : ""}`;
  const isSportsSubsection = section.slug === "sports" && Boolean(subsection);
  const sportsImage = sportsHeroBanner ?? `/sports/${subsection?.slug}.webp`;

  // Desk follow state — only shown on parent-desk pages.
  const user = await getSessionUser();
  const deskStatus = !subsection
    ? (await getFollowStatuses(user?.id, [{ targetType: "desk", targetId: section.slug }])).get(
        `desk:${section.slug}`,
      )
    : undefined;

  return (
    <>
      <BreadcrumbJsonLd section={section} subsection={subsection} />
      {isSportsSubsection ? (
        <>
          <header
            className="sports-subsection-hero"
            style={{
              backgroundImage: `linear-gradient(90deg, rgb(8 10 14 / 88%), rgb(8 10 14 / 20%)), linear-gradient(0deg, rgb(8 10 14 / 48%), transparent 72%), url("${sportsImage}")`,
            }}
          >
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link> · <Link href="/sports">Sports</Link> ·{" "}
              <span>{subsection?.name}</span>
            </nav>
            <p className="kicker">Good Morning Indian · Sports</p>
            <h1>{current.name}</h1>
            {current.blurb && <p>{current.blurb}</p>}
          </header>
          <SportsNav active={subsection?.slug} />
        </>
      ) : (
        <header className="page-head">
          {subsection && (
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Home</Link> · <Link href={`/${section.slug}`}>{section.name}</Link> ·{" "}
              <span>{subsection.name}</span>
            </nav>
          )}
          <h1>{current.name}</h1>
          {current.blurb && <p>{current.blurb}</p>}
          {!subsection && section.newsletter !== false && (
            <div className="desk-follow desk-letter">
              <div>
                <p className="desk-letter-title">The {section.name} briefing</p>
                <p className="desk-letter-sub">
                  Follow this desk to get its stories in your feed and newsletters.
                </p>
              </div>
              <FollowButton
                targetType="desk"
                targetId={section.slug}
                signedIn={Boolean(user)}
                returnTo={`/${section.slug}`}
                initial={deskStatus}
              />
            </div>
          )}
          {items.length > 0 && (
            <SubsectionNav section={section} items={items} activeSlug={subsection?.slug} />
          )}
        </header>
      )}

      {(bundle.blocks.some((block) => block.articles.length > 0) ||
        (bundle.feed?.articles.length ?? 0) > 0) && (
        <AdSlot placement="desk-category" />
      )}
      <SectionRenderer
        bundle={bundle}
        page={page}
        basePath={basePath}
        signedIn={signedIn}
        savedSlugs={savedSlugs}
      />
    </>
  );
}
