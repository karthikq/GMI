import Link from "next/link";
import type { Article } from "@/lib/api";

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short" });

const acrossDate = (value: string) => {
  const date = new Date(value);
  return `${monthFormat.format(date).toUpperCase()} ${date.getDate()}`;
};

export function ArticleImage({
  article,
  className,
  alt,
}: {
  article: Article;
  className?: string;
  // Overrides the stored alt text (e.g. the story page falls back to the
  // headline); decorative uses keep the default empty alt.
  alt?: string;
}) {
  return (
    // Remote placeholder photos; next/image would need the host allow-listed and gains nothing here.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={article.image} alt={alt ?? article.imageAlt ?? ""} loading="lazy" className={className} />
  );
}

export function Meta({ article }: { article: Article }) {
  return (
    <p className="meta">
      <span>By {article.author}</span>
      <span>{article.ago}</span>
      <span>{article.readMinutes} min read</span>
    </p>
  );
}

type Props = {
  article: Article;
  variant?: "card" | "row" | "brief" | "mini" | "across";
  showSection?: boolean;
};

export default function ArticleCard({ article, variant = "card", showSection = true }: Props) {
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
          <ArticleImage article={article} />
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
          <ArticleImage article={article} />
        </Link>
        <div className="across-body">
          <div className="across-meta">
            <Link href={`/${article.section}`} className="across-section">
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
            By {article.author} <span aria-hidden="true">·</span> {article.readMinutes} min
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
            <Link href={`/${article.section}`} className="kicker">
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
