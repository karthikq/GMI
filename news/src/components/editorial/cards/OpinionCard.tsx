import Link from "next/link";
import { articleHref, ArticleImage, initials, Meta, shortArticleAuthor, type CardProps } from "./shared";

// Columnist card: author credit first, then headline and excerpt — the
// opinion desk's signature layout. Articles carry no author photo, so the
// avatar falls back to initials like the homepage columnist chip.
export default function OpinionCard({ article }: CardProps) {
  const href = articleHref(article);
  return (
    <article className="ed-opinion news-article-card">
      <div className="columnist">
        <span className="avatar" aria-hidden="true">
          {initials(article.author)}
        </span>
        <div>
          <strong>{shortArticleAuthor(article.author)}</strong>
          <span>{article.authorRole ?? "Columnist"} · {article.city}</span>
        </div>
      </div>
      <h3 className="news-article-title">
        <Link href={href}>{article.title}</Link>
      </h3>
      <p className="dek ed-excerpt">{article.dek}</p>
      <Meta article={article} />
      <Link href={href} className="card-image news-article-thumb" tabIndex={-1} aria-hidden="true">
        <ArticleImage article={article} sizes="112px" />
      </Link>
    </article>
  );
}
