import Link from "next/link";
import type { CSSProperties } from "react";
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
}: {
  title: string;
  viewAll?: string;
  layout: LayoutType;
  block?: Partial<LayoutBlock>;
} & LayoutProps) {
  if (!articles.length && block?.hideEmptyBlocks !== false) return null;

  const classes = [
    "section-block",
    block?.sectionBackground && `bg-${block.sectionBackground}`,
    block?.sectionSpacing && `space-${block.sectionSpacing}`,
    block?.deviceVisibility && `visible-${block.deviceVisibility}`,
    block?.imageAspectRatio && `ratio-${block.imageAspectRatio.replace("/", "-")}`,
  ].filter(Boolean).join(" ");
  const style = block?.descriptionLineClamp
    ? ({ "--ed-description-lines": block.descriptionLineClamp } as CSSProperties)
    : undefined;
  const head = (
    <div className="section-head">
      <h2>{title}</h2>
      {viewAll && (
        <Link href={viewAll} className="more">
          View all →
        </Link>
      )}
    </div>
  );
  const body = (
    <ArticleLayoutRenderer
      layout={layout}
      articles={articles}
      signedIn={signedIn}
      savedSlugs={savedSlugs}
      adaptiveFallback={block?.adaptiveFallback}
    />
  );

  if (layout === "premium-collection") {
    return (
      <section className={`band dark ed-block ${classes}`} style={style} data-description={block?.showDescription === false ? "hidden" : "shown"} data-author={block?.showAuthor === false ? "hidden" : "shown"} data-reading-time={block?.showReadingTime === false ? "hidden" : "shown"}>
        {head}
        {articles.length ? body : <p className="side-note">No stories available yet.</p>}
      </section>
    );
  }
  return (
    <section className={`ed-block ${classes}`} style={style} data-description={block?.showDescription === false ? "hidden" : "shown"} data-author={block?.showAuthor === false ? "hidden" : "shown"} data-reading-time={block?.showReadingTime === false ? "hidden" : "shown"}>
      {head}
      {articles.length ? body : <p className="side-note">No stories available yet.</p>}
    </section>
  );
}
