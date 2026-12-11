import Link from "next/link";
import { redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import TranslationAdminActions from "@/components/TranslationAdminActions";
import TranslationReviewRow from "@/components/TranslationReviewRow";

const PAGE_SIZE = 10;

export default async function TranslationAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "editor")) redirect("/signin");
  await connect();
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const [translations, pending, review, failed, outdated, completed, total, translationCount] = await Promise.all([
    collections.articleTranslations.find({}).sort({ updatedAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray(),
    collections.translationJobs.countDocuments({ status: "pending" }),
    collections.articleTranslations.countDocuments({ status: { $in: ["translated", "awaiting_review"] } }),
    collections.translationJobs.countDocuments({ status: "failed" }),
    collections.articleTranslations.countDocuments({ status: "outdated" }),
    collections.articleTranslations.countDocuments({ status: { $in: ["reviewed", "published"] } }),
    collections.articles.countDocuments({ publishedAt: { $lte: new Date() } }),
    collections.articleTranslations.countDocuments({}),
  ]);
  const articleIds = [...new Set(translations.map((item) => String(item.articleId)))]
    .filter(ObjectId.isValid)
    .map((id) => new ObjectId(id));
  const articles = articleIds.length
    ? await collections.articles.find({ _id: { $in: articleIds } }).project({ title: 1, dek: 1, lead: 1, body: 1 }).toArray()
    : [];
  const originalById = new Map(articles.map((article) => [String(article._id), article]));

  return (
    <section>
      <header className="page-head">
        <p className="kicker">Newsroom</p>
        <h1>Translations</h1>
      </header>
      <div className="admin-grid">
        <article><strong>{total}</strong><span>Total published articles</span></article>
        <article><strong>{completed}</strong><span>Reviewed or published</span></article>
        <article><strong>{pending}</strong><span>Pending jobs</span></article>
        <article><strong>{review}</strong><span>Awaiting review</span></article>
        <article><strong>{failed}</strong><span>Failed jobs</span></article>
        <article><strong>{outdated}</strong><span>Outdated translations</span></article>
      </div>
      <TranslationAdminActions />
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Article / comparison</th><th>Target language</th><th>Status</th><th>Provider</th><th>Updated</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {translations.map((translation) => {
              const original = originalById.get(String(translation.articleId));
              return (
                <TranslationReviewRow
                  key={String(translation._id)}
                  translationId={String(translation._id)}
                  articleId={String(translation.articleId)}
                  language={translation.language}
                  status={translation.status}
                  provider={translation.provider}
                  updatedAt={translation.updatedAt?.toLocaleString?.() ?? ""}
                  original={{
                    title: original?.title ?? String(translation.articleId),
                    dek: original?.dek ?? "",
                    lead: original?.lead ?? "",
                    body: original?.body ?? [],
                  }}
                  translated={{
                    title: translation.title,
                    standfirst: translation.standfirst ?? "",
                    lead: translation.lead ?? "",
                    summary: translation.summary ?? "",
                    content: translation.content,
                    seoTitle: translation.seoTitle ?? "",
                    seoDescription: translation.seoDescription ?? "",
                    imageAlt: translation.imageAlt ?? "",
                    imageCaption: translation.imageCaption ?? "",
                    pullQuote: translation.pullQuote ?? "",
                    poll: translation.poll,
                    quiz: translation.quiz,
                    imageCaptions: translation.imageCaptions,
                  }}
                />
              );
            })}
          </tbody>
        </table>
      </div>
      <nav className="pagination" aria-label="Translation pages">
        {page > 1 && <Link href={`/admin/translations?page=${page - 1}`}>Previous</Link>}
        <span>Page {page} of {Math.max(1, Math.ceil(translationCount / PAGE_SIZE))}</span>
        {page * PAGE_SIZE < translationCount && <Link href={`/admin/translations?page=${page + 1}`}>Next</Link>}
      </nav>
    </section>
  );
}
