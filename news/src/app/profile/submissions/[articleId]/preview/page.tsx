import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import ArticleBodyBlock from "@/components/ArticleBodyBlock";
import { getSessionUser } from "@/lib/auth";
import { submissionDetail } from "@/lib/reviewService";

export const instant = false;

export const metadata: Metadata = {
  title: "Story preview",
  robots: { index: false, follow: false },
};

export default async function SubmissionPreviewPage({
  params,
}: {
  params: Promise<{ articleId: string }>;
}) {
  const { articleId } = await params;
  const user = await getSessionUser();
  if (!user) {
    redirect(`/signin?callbackUrl=${encodeURIComponent(`/profile/submissions/${articleId}/preview`)}`);
  }

  const detail = await submissionDetail(articleId, user);
  if (!detail || "error" in detail) notFound();

  const { row, content, authorName } = detail;
  const image = content?.image === null ? undefined : content?.image ?? row.image;

  return (
    <main className="wrap">
      <p className="cms-note" role="status">
        Private story preview — this story is not publicly available until it is published.
      </p>
      <article className="story">
        <header className="story-head">
          <p className="story-kicker">
            <span className="tag solid">{row.section}</span>
            <span className="tag type">Preview</span>
          </p>
          <h1>{content?.title ?? row.title}</h1>
          {(content?.dek ?? row.dek) && (
            <p className="dek">{content?.dek ?? row.dek}</p>
          )}
          <div className="byrow">
            <div className="by-info">
              <p className="by-name">By {content?.author ?? authorName ?? "Good Morning Indian"}</p>
              <p className="by-meta">Editorial status: {row.statusLabel}</p>
            </div>
          </div>
        </header>

        {image && (
          <figure className="story-cover">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt={content?.imageAlt || content?.title || row.title} />
            {(content?.imageCaption || content?.imageCredit) && (
              <figcaption className="figcap">
                {content.imageCaption}
                {content.imageCredit && (
                  <span>
                    {content.imageCaption ? " · " : ""}
                    Credit: {content.imageCredit}
                  </span>
                )}
              </figcaption>
            )}
          </figure>
        )}

        {content ? (
          <div className="story-content-layout">
            <div className="story-body">
              {content.lead && <p>{content.lead}</p>}
              {content.body.map((block, index) => (
                <ArticleBodyBlock html={block} key={index} />
              ))}
            </div>
          </div>
        ) : (
          <p className="empty-state">The submitted story content is not available for preview.</p>
        )}

        <div className="submitted-actions">
          <Link className="button outline" href={`/profile/submissions/${row.id}`}>
            Back to submission details
          </Link>
          <Link className="button outline" href="/profile/submissions">
            My submissions
          </Link>
        </div>
      </article>
    </main>
  );
}
