"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import type { Article } from "@/lib/api";

const acrossDate = (value: string, locale: string) => {
  const date = new Date(value);
  return `${new Intl.DateTimeFormat(locale, { month: "short" }).format(date).toUpperCase()} ${date.getDate()}`;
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

export function Meta({
  article,
  minReadLabel,
  byLabel,
}: {
  article: Article;
  minReadLabel?: string;
  byLabel?: string;
}) {
  const { t } = useTranslation(["article", "common"]);
  return (
    <p className="meta">
      <span>{byLabel ?? t("article.by", { ns: "article" })} {article.author}</span>
      <span>{article.ago}</span>
      <span>{article.readMinutes} {minReadLabel ?? t("chrome.minRead", { ns: "common" })}</span>
    </p>
  );
}

type Props = {
  article: Article;
  variant?: "card" | "row" | "brief" | "mini" | "across";
  showSection?: boolean;
};

export default function ArticleCard({ article, variant = "card", showSection = true }: Props) {
  const { t, i18n } = useTranslation(["article", "common", "navigation"]);
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const href = `/article/${article.slug}`;
  // Plan labels only — a Premium Plus tag where the access level demands it
  // and the report type on deep-dives. No badge for ordinary stories.
  const labels = (
    <>
      {article.articleType === "deep-dive" && <span className="tag type">{t("article.deepDive", { ns: "article" })}</span>}
      {article.accessLevel === "premium-plus" && (
        <span className="tag premium-plus">{t("article.premium", { ns: "article" })} Plus</span>
      )}
      {article.earlyAccess && <span className="tag early-access">{t("common.early", { ns: "common" })}</span>}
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
            <span>{article.readMinutes} {t("chrome.minRead", { ns: "common" })}</span>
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
              {i18n.exists(`sections.${article.section}`, { ns: "navigation" })
                ? t(`sections.${article.section}`, { ns: "navigation" })
                : article.sectionName}
            </Link>
            {labels}
            <time dateTime={article.publishedAt}>{acrossDate(article.publishedAt, locale)}</time>
          </div>
          <h3>
            <Link href={href}>{article.title}</Link>
          </h3>
          <p className="across-dek">{article.dek}</p>
          <p className="across-byline">
            {t("article.by", { ns: "article" })} {article.author} <span aria-hidden="true">·</span> {article.readMinutes} {t("chrome.minRead", { ns: "common" })}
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
              {article.subsectionName ??
                (i18n.exists(`sections.${article.section}`, { ns: "navigation" })
                  ? t(`sections.${article.section}`, { ns: "navigation" })
                  : article.sectionName)}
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
