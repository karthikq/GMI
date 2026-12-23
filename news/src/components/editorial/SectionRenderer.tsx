import Link from "next/link";
import type { MarketView } from "@/lib/api";
import type { SectionBundle } from "@/lib/queries";
import SectionBlock from "./SectionBlock";
import SportsLayoutBlock from "./SportsLayoutBlock";
import SubsectionTabs from "./SubsectionTabs";

// The ordered block program of a section/subsection page. The "all" feed is
// rendered last with its own pagination; editorial blocks only show on the
// first page — deeper pages are pure archive, same as before.
export default function SectionRenderer({
  bundle,
  page,
  basePath,
  signedIn,
  savedSlugs,
  marketData = [],
}: {
  bundle: SectionBundle;
  page: number;
  basePath: string;
  signedIn?: boolean;
  savedSlugs?: ReadonlySet<string>;
  marketData?: MarketView[];
}) {
  const feed = bundle.feed;
  const pageSize = feed ? feed.block.pageSize ?? feed.block.articleCount : 1;
  const pages = feed ? Math.max(1, Math.ceil(feed.total / pageSize)) : 1;
  const hasMarketNews = Boolean(
    feed?.total ||
    bundle.blocks.some(({ block, articles, subsections }) =>
      (block.source === "all" && articles.length > 0) ||
      (subsections ?? []).some((subsection) => subsection.block.source === "all" && subsection.articles.length > 0),
    ),
  );
  const renderBlock = (
    resolved: SectionBundle["blocks"][number],
    hideHeading = false,
  ) => {
    const { block, articles, viewAll, subsections } = resolved;
    if (block.sportsWidgetType) {
      return <SportsLayoutBlock key={block.id} block={block} />;
    }
    if (subsections?.length && (block.structureType ?? "single") !== "single") {
      const sections = subsections.map((subsection) => ({
        id: subsection.block.id,
        title: subsection.block.title,
        content: renderBlock(subsection, block.structureType === "tabbed"),
      }));
      const content = block.structureType === "tabbed"
        ? <SubsectionTabs sections={sections} />
        : <div className="ed-subsection-stack">{sections.map((section) => (
            <div key={section.id}>{section.content}</div>
          ))}</div>;
      return (
        <SectionBlock
          key={block.id}
          title={block.title}
          viewAll={viewAll}
          layout={block.layout}
          articles={[]}
          signedIn={signedIn}
          savedSlugs={savedSlugs}
          block={block}
          structuredContent={content}
          marketData={marketData}
          marketNewsAvailable={hasMarketNews}
          hideHeading={hideHeading}
        />
      );
    }
    return (
      <SectionBlock
        key={block.id}
        title={block.title}
        viewAll={viewAll}
        layout={block.layout}
        articles={articles}
        signedIn={signedIn}
        savedSlugs={savedSlugs}
        block={block}
        marketData={marketData}
        marketNewsAvailable={hasMarketNews}
        hideHeading={hideHeading}
        id={bundle.section.slug === "markets" && block.source === "all" ? "market-news" : undefined}
      />
    );
  };

  return (
    <>
      {page === 1 &&
        bundle.blocks.map((resolved) => renderBlock(resolved))}

      {feed && (
        <>
          <SectionBlock
            title={feed.block.title}
            layout={feed.block.layout}
            articles={feed.articles}
            signedIn={signedIn}
            savedSlugs={savedSlugs}
            block={feed.block}
            id={bundle.section.slug === "markets" ? "market-news" : undefined}
          />
          {!feed.articles.length && page === 1 && !bundle.blocks.length && (
            <div className="notice">
              <h1>No stories yet</h1>
              <p>Nothing has been published under {feed.block.title} so far.</p>
              <Link href={basePath} className="button outline">
                Back to top
              </Link>
            </div>
          )}
          {!feed.articles.length && page > 1 && (
            <div className="notice">
              <h1>That&apos;s everything</h1>
              <p>There are no more stories in this section.</p>
              <Link href={basePath} className="button outline">
                Back to the first page
              </Link>
            </div>
          )}
          {pages > 1 && feed.block.paginationEnabled !== false && (
            <nav className="pager" aria-label="Pagination">
              {page > 1 ? (
                <Link href={`${basePath}?page=${page - 1}`} className="button outline">
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="pager-info">
                Page {page} of {pages} · {feed.total} {feed.total === 1 ? "story" : "stories"}
              </span>
              {page < pages ? (
                <Link href={`${basePath}?page=${page + 1}`} className="button outline">
                  Older →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </>
  );
}
