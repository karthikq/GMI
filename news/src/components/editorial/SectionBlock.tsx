import Link from "next/link";
import type { CSSProperties } from "react";
import type { ReactNode } from "react";
import type { MarketView } from "@/lib/api";
import type { LayoutBlock, LayoutType } from "@/lib/layouts";
import ArticleLayoutRenderer from "./ArticleLayoutRenderer";
import type { LayoutProps } from "./layouts/shared";

// One titled content block on a section page — heading rule, optional
// "View all" link, then the resolved layout. The premium collection renders
// inside the dark full-bleed band instead of a plain block.
export default function SectionBlock({
  title,
  viewAll,
  layout,
  articles,
  signedIn,
  savedSlugs,
  block,
  marketData,
  marketNewsAvailable,
  structuredContent,
  hideHeading = false,
  id,
}: {
  title: string;
  viewAll?: string;
  layout: LayoutType;
  block?: Partial<LayoutBlock>;
  marketData?: MarketView[];
  marketNewsAvailable?: boolean;
  structuredContent?: ReactNode;
  hideHeading?: boolean;
  id?: string;
} & LayoutProps) {
  if (
    structuredContent === undefined &&
    layout !== "market-pulse" &&
    !articles.length &&
    block?.hideEmptyBlocks !== false
  ) return null;

  const classes = [
    "section-block",
    block?.sectionBackground && `bg-${block.sectionBackground}`,
    block?.sectionSpacing && `space-${block.sectionSpacing}`,
    block?.deviceVisibility && `visible-${block.deviceVisibility}`,
    block?.imageAspectRatio !== "auto" &&
      `ratio-${(block?.imageAspectRatio ?? "16/9").replace("/", "-")}`,
  ].filter(Boolean).join(" ");
  const style = block?.descriptionLineClamp
    ? ({ "--ed-description-lines": block.descriptionLineClamp } as CSSProperties)
    : undefined;
  const head = (
    <div className="section-head">
      {!hideHeading && <h2>{title}</h2>}
      {viewAll && (
        <Link href={viewAll} className="more">
          View all →
        </Link>
      )}
    </div>
  );
  const body = structuredContent ?? (
    <ArticleLayoutRenderer
      layout={layout}
      articles={articles}
      signedIn={signedIn}
      savedSlugs={savedSlugs}
      adaptiveFallback={block?.adaptiveFallback}
      marketData={marketData}
      marketConfig={block?.marketConfig}
      marketNewsAvailable={marketNewsAvailable}
    />
  );

  if (layout === "premium-collection") {
    return (
      <section id={id} className={`band dark ed-block ${classes}`} style={style} data-description={block?.showDescription === false ? "hidden" : "shown"} data-author={block?.showAuthor === false ? "hidden" : "shown"} data-reading-time={block?.showReadingTime === false ? "hidden" : "shown"}>
        {!hideHeading && head}
        {structuredContent !== undefined || articles.length
          ? body
          : <p className="side-note">No stories available yet.</p>}
      </section>
    );
  }
  return (
    <section id={id} className={`ed-block ${classes}`} style={style} data-description={block?.showDescription === false ? "hidden" : "shown"} data-author={block?.showAuthor === false ? "hidden" : "shown"} data-reading-time={block?.showReadingTime === false ? "hidden" : "shown"}>
      {!hideHeading && head}
      {structuredContent !== undefined || layout === "market-pulse" || articles.length ? body : <p className="side-note">No stories available yet.</p>}
    </section>
  );
}
