import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Offline, PageSkeleton } from "@/components/States";
import { getEditorsPicks } from "@/lib/api";

export const metadata: Metadata = {
  title: "Editor's Picks",
  description: "Handpicked stories from our editorial team.",
  alternates: { canonical: "/editors-picks" },
  openGraph: {
    title: "Editor's Picks",
    description: "Handpicked stories from our editorial team.",
    url: "/editors-picks",
    type: "website",
    siteName: "Good Morning Indian",
  },
};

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
            <article key={article.slug} className="ep-card">
              <Link
                href={`/article/${article.slug}`}
                className="card-image"
                tabIndex={-1}
                aria-hidden="true"
              >
                {/* Remote hosted photos; next/image gains nothing here. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={article.image} alt="" loading="lazy" />
              </Link>
              <Link href={`/${article.section}`} className="ep-desk">
                {article.subsectionName ?? article.sectionName}
              </Link>
              <h3>
                <Link href={`/article/${article.slug}`}>{article.title}</Link>
              </h3>
              <p className="ep-dek">{article.dek}</p>
              <p className="ep-meta">
                <span>By {article.author}</span>
                <span>{article.readMinutes} min read</span>
              </p>
            </article>
          ))}
        </div>
      ) : (
        <div className="notice">
          <h1>No picks yet</h1>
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
