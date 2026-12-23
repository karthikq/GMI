import Link from "next/link";
import { articleHref, ArticleImage, Kicker, Meta, type CardProps } from "./shared";

// Headline-only card — trending lists, most-read rails and secondary
// headlines. `rank` draws the big ordinal used by most-read blocks.
export default function CompactCard({
  article,
  rank,
}: CardProps & { rank?: number }) {
  const href = articleHref(article);
  return (
    <article className="ed-compact news-article-card">
      {typeof rank === "number" && <span className="ed-rank">{rank}</span>}
      <div className="news-article-copy">
        <div className="news-article-kicker"><Kicker article={article} /></div>
        <h3 className="news-article-title">
          <Link href={href}>{article.title}</Link>
        </h3>
        <Meta article={article} />
      </div>
      <Link href={href} className="card-image news-article-thumb" tabIndex={-1} aria-hidden="true">
        <ArticleImage article={article} sizes="112px" />
      </Link>
    </article>
  );
}
