import Link from "next/link";
import { shortArticleAuthor } from "@/components/ArticleCard";
import type { Article } from "@/lib/api";
import { StaggerContainer, StaggerItem } from "@/components/ScrollReveal";

// The hand-picked homepage strip — renders server-side from the stored slug
// list. Shows the first three picks; /editors-picks lists the full program.
export default function EditorsPicks({ articles }: { articles: Article[] }) {
  const picks = articles.slice(0, 3);
  if (!picks.length) return null;

  return (
    <section className="editors-picks" aria-labelledby="editors-picks-heading">
      <div className="ep-head">
        <div className="ep-titles">
          <h2 id="editors-picks-heading">Editor&apos;s Picks</h2>
          <p className="ep-sub">Handpicked stories from our editorial team.</p>
        </div>
        <Link href="/editors-picks" className="more">
          View all →
        </Link>
      </div>
      <StaggerContainer className="ep-grid">
        {picks.map((article, index) => (
          <StaggerItem as="article" key={article.slug} index={index} className="ep-card news-article-card">
            <Link
              href={`/article/${article.slug}`}
              className="card-image"
              tabIndex={-1}
              aria-hidden="true"
            >
              {/* Remote hosted photos; next/image gains nothing here. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={article.image}
                alt={article.imageAlt?.trim() || article.title}
                width="1200"
                height="800"
                loading="lazy"
              />
            </Link>
            <div className="ep-card-copy news-article-copy">
              <Link href={`/${article.section}`} className="ep-desk news-article-kicker">
                {article.subsectionName ?? article.sectionName}
              </Link>
              <h3 className="news-article-title">
                <Link href={`/article/${article.slug}`}>{article.title}</Link>
              </h3>
              <p className="ep-dek news-card-excerpt">{article.dek}</p>
              <p className="ep-meta article-card-meta" title={`By ${article.author} · ${article.ago} · ${article.readMinutes} min read`}>
                By {shortArticleAuthor(article.author)} · {article.ago} · {article.readMinutes} min read
              </p>
            </div>
          </StaggerItem>
        ))}
      </StaggerContainer>
    </section>
  );
}
