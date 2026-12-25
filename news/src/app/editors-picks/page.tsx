import Link from "next/link";
import { Suspense } from "react";
import { shortArticleAuthor } from "@/components/ArticleCard";
import { Offline, PageSkeleton } from "@/components/States";
import { getEditorsPicks } from "@/lib/api";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Editor's Picks",
  description: "Handpicked stories from our editorial team.",
  path: "/editors-picks",
});

async function Content() {
  const picks = await getEditorsPicks();
  if (!picks) return <Offline />;

  return (
    <>
      <header className="page-head">
        <p className="kicker">Editorial</p>
        <h1>Editor&apos;s Picks</h1>
        <p>Handpicked stories from our editorial team.</p>
      </header>

      {picks.articles.length ? (
        <div className="ep-list">
          {picks.articles.map((article) => (
            <article key={article.slug} className="ep-card news-article-card">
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
            </article>
          ))}
        </div>
      ) : (
        <div className="notice">
          <h2>No picks yet</h2>
          <p>The editorial team hasn&apos;t published any picks so far.</p>
          <Link href="/" className="button outline">
            Back to the front page
          </Link>
        </div>
      )}
    </>
  );
}

export default function EditorsPicksPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
