import Link from "next/link";
import { shortArticleAuthor } from "@/components/ArticleCard";
import type { Article } from "@/lib/api";
import { UnsaveButton } from "./actions";

// Compact editorial card for saved stories — 16:10 cover on desktop, flips to
// a text-left / square-thumb-right row on small screens via .save-card CSS.
export default function SaveCard({
  article,
  removable,
}: {
  article: Article;
  removable?: boolean;
}) {
  const href = `/article/${article.slug}`;
  return (
    <article className="save-card news-article-card">
      <Link href={href} className="card-image save-card-img" tabIndex={-1} aria-hidden="true">
        {/* Remote placeholder photos; next/image gains nothing here. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={article.image} alt="" loading="lazy" />
      </Link>
      <div className="save-card-body">
        <Link href={`/${article.section}`} className="kicker news-article-kicker">
          {article.subsectionName ?? article.sectionName}
        </Link>
        <h3 className="news-article-title">
          <Link href={href}>{article.title}</Link>
        </h3>
        <p className="meta article-card-meta" title={`By ${article.author} · ${article.ago} · ${article.readMinutes} min read`}>
          By {shortArticleAuthor(article.author)} · {article.ago} · {article.readMinutes} min read
        </p>
        {removable ? <UnsaveButton slug={article.slug} section={article.section} /> : null}
      </div>
    </article>
  );
}
