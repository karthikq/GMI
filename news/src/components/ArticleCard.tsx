import Link from "next/link";
import type { Article } from "@/lib/api";
import { stripByPrefix } from "@/lib/byline";
import ArticleImageClient from "./ArticleImageClient";
import SaveButton from "./SaveButton";

export function ArticleImage({
  article,
  className,
  alt,
  loading = "lazy",
  fetchPriority,
  sizes = "(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 33vw",
}: {
  article: Article;
  className?: string;
  // Overrides the stored alt text (e.g. the story page falls back to the
  // headline); decorative uses keep the default empty alt.
  alt?: string;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  sizes?: string;
}) {
  const image = article.image;
  let unoptimized = true;
  if (image.startsWith("/") && !image.startsWith("//")) {
    unoptimized = false;
  } else {
    try {
      const url = new URL(image);
      const apiUrl = process.env.NEWS_API_URL;
      const apiOrigin = apiUrl ? new URL(apiUrl).origin : "";
      unoptimized = !(
        (url.protocol === "https:" &&
          (url.hostname === "res.cloudinary.com" || url.hostname === "picsum.photos")) ||
        (apiOrigin && url.origin === apiOrigin)
      );
    } catch {
      unoptimized = true;
    }
  }

  return (
    <ArticleImageClient
      src={image}
      alt={alt ?? (article.imageAlt?.trim() || article.title)}
      className={className}
      loading={loading}
      fetchPriority={fetchPriority}
      sizes={sizes}
      unoptimized={unoptimized}
    />
  );
}

export function Meta({ article }: { article: Article }) {
  const author = shortArticleAuthor(article.author);
  return (
    <p
      className="meta article-card-meta"
      title={`By ${stripByPrefix(article.author)} · ${article.ago} · ${article.readMinutes} min read`}
    >
      <span className="article-card-author">By {author}</span>
      <span className="article-card-meta-separator article-card-author-separator"> · </span>
      <span>{article.ago}</span>
      <span className="article-card-meta-separator article-card-read-separator"> · </span>
      <span className="article-card-read-time">{article.readMinutes} min read</span>
    </p>
  );
}

export function firstArticleAuthor(author: string) {
  const cleaned = stripByPrefix(author);
  return cleaned.split(/\s*(?:,|;|&|\band\b)\s*/i).find(Boolean)?.trim() ?? cleaned;
}

export function shortArticleAuthor(author: string) {
  const cleaned = stripByPrefix(author);
  const first = firstArticleAuthor(cleaned);
  return first !== cleaned ? `${first} et al.` : cleaned;
}

type Props = {
  article: Article;
  variant?: "card" | "row" | "brief" | "mini" | "across";
  showSection?: boolean;
  highlightBreakingDesk?: boolean;
  signedIn?: boolean;
  saved?: boolean;
};

export default function ArticleCard({
  article,
  variant = "card",
  showSection = true,
  highlightBreakingDesk = false,
  signedIn,
  saved = false,
}: Props) {
  const href = `/article/${article.slug}`;
  // Plan labels only — a Premium Plus tag where the access level demands it
  // and the report type on deep-dives. No badge for ordinary stories.
  const labels = (
    <>
      {article.articleType === "deep-dive" && <span className="tag type">Deep-dive</span>}
      {article.accessLevel === "premium-plus" && (
        <span className="tag premium-plus">Premium Plus</span>
      )}
      {article.earlyAccess && <span className="tag early-access">Early</span>}
    </>
  );

  if (variant === "mini") {
    return (
      <article className="mini news-article-card news-article-mini">
        <Link href={href} className="card-image" tabIndex={-1} aria-hidden="true">
          <ArticleImage article={article} sizes="96px" />
        </Link>
        <div className="mini-body news-article-copy">
          <Link href={`/${article.section}`} className="news-article-kicker">
            {article.subsectionName ?? article.sectionName}
          </Link>
          <h3 className="news-article-title">
            <Link href={href}>{article.title}</Link>
          </h3>
          <Meta article={article} />
        </div>
      </article>
    );
  }

  if (variant === "across") {
    return (
      <article className="card across-card news-article-card">
        <Link href={href} className="card-image" tabIndex={-1} aria-hidden="true">
          <ArticleImage article={article} sizes="(max-width: 680px) 104px, 30vw" />
        </Link>
        <div className="across-body">
          <div className="across-meta">
            <Link
              href={`/${article.section}`}
              className={`across-section${highlightBreakingDesk ? " breaking-desk" : ""}`}
            >
              {article.sectionName}
            </Link>
            {labels}
          </div>
          <h3>
            <Link href={href}>{article.title}</Link>
          </h3>
          <p className="across-dek news-card-excerpt">{article.dek}</p>
          <div className="across-byline article-card-meta-row">
            <Meta article={article} />
            {signedIn !== undefined && (
              <span className="across-save">
                <SaveButton
                  slug={article.slug}
                  section={article.section}
                  initialSaved={saved}
                  signedIn={signedIn}
                  compact
                />
              </span>
            )}
          </div>
        </div>
      </article>
    );
  }

  if (variant === "brief") {
    return (
      <article className="brief">
        <span className="kicker muted">{article.city}</span>
        <h3>
          <Link href={href}>{article.title}</Link>
        </h3>
      </article>
    );
  }

  return (
    <article className={`card news-article-card${variant === "row" ? " row" : ""}`}>
      <Link href={href} className="card-image" tabIndex={-1} aria-hidden="true">
        <ArticleImage article={article} />
      </Link>
      <div className="card-body news-article-copy">
        <p className="card-kicker news-article-kicker">
          {showSection && (
            <Link
              href={`/${article.section}`}
              className={`kicker${highlightBreakingDesk ? " breaking-desk" : ""}`}
            >
              {article.subsectionName ?? article.sectionName}
            </Link>
          )}
          {labels}
        </p>
        <h3>
          <Link href={href}>{article.title}</Link>
        </h3>
        {article.dek && <p className="dek news-card-excerpt">{article.dek}</p>}
        <Meta article={article} />
      </div>
    </article>
  );
}
