import Link from "next/link";
import type { Article } from "@/lib/api";
import ArticleImageClient from "./ArticleImageClient";
import SaveButton from "./SaveButton";

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short" });

const acrossDate = (value: string) => {
  const date = new Date(value);
  return `${monthFormat.format(date).toUpperCase()} ${date.getDate()}`;
};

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
      alt={alt ?? article.imageAlt ?? ""}
      className={className}
      loading={loading}
      fetchPriority={fetchPriority}
      sizes={sizes}
      unoptimized={unoptimized}
    />
  );
}

export function Meta({ article }: { article: Article }) {
  const authorTitle = /[,;]|\band\b/i.test(article.author)
    ? `By ${article.author}`
    : undefined;
  return (
    <p className="meta">
      <span title={authorTitle}>By {article.author}</span>
      <span>{article.ago}</span>
      <span>{article.readMinutes} min read</span>
    </p>
  );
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
      <article className="mini">
        <Link href={href} className="card-image" tabIndex={-1} aria-hidden="true">
          <ArticleImage article={article} sizes="96px" />
        </Link>
        <div className="mini-body">
          <h3>
            <Link href={href}>{article.title}</Link>
          </h3>
          <p className="meta">
            <span>{article.ago}</span>
            <span>{article.readMinutes} min read</span>
          </p>
        </div>
      </article>
    );
  }

  if (variant === "across") {
    return (
      <article className="card across-card">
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
            <time dateTime={article.publishedAt}>{acrossDate(article.publishedAt)}</time>
          </div>
          <h3>
            <Link href={href}>{article.title}</Link>
          </h3>
          <p className="across-dek">{article.dek}</p>
          <p className="across-byline">
            <span className="across-byline-desktop">
              By {article.author} <span aria-hidden="true">·</span> {article.readMinutes} min
            </span>
            <span className="across-byline-author">By {article.author}</span>
            <span className="across-mobile-meta">
              {article.ago} <span aria-hidden="true">·</span> {article.readMinutes} min read
            </span>
            {signedIn !== undefined && (
              <span className="across-save">
                <SaveButton
                  slug={article.slug}
                  section={article.section}
                  initialSaved={saved}
                  signedIn={signedIn}
                />
              </span>
            )}
          </p>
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
    <article className={variant === "row" ? "card row" : "card"}>
      <Link href={href} className="card-image" tabIndex={-1} aria-hidden="true">
        <ArticleImage article={article} />
      </Link>
      <div className="card-body">
        <p className="card-kicker">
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
        {variant === "row" && <p className="dek">{article.dek}</p>}
        <Meta article={article} />
      </div>
    </article>
  );
}
