import Link from "next/link";
import { ObjectId } from "mongodb";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import CommentModerationActions from "@/components/admin/CommentModerationActions";

export default async function CommentModerationPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin" && user.role !== "editor") {
    return <section className="compose"><h1>Comment moderation</h1><p>Editors and admins only.</p></section>;
  }
  await connect();
  const [comments, stats] = await Promise.all([
    collections.articleComments.find({}).sort({ createdAt: -1 }).limit(100).toArray(),
    (async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const [total, approved, pending, reported, rejected, removed, postedToday] = await Promise.all([
        collections.articleComments.countDocuments({}),
        collections.articleComments.countDocuments({ status: "approved" }),
        collections.articleComments.countDocuments({ status: "pending" }),
        collections.articleComments.countDocuments({ reportCount: { $gt: 0 } }),
        collections.articleComments.countDocuments({ status: "rejected" }),
        collections.articleComments.countDocuments({ status: "removed" }),
        collections.articleComments.countDocuments({ createdAt: { $gte: today } }),
      ]);
      return { total, approved, pending, reported, rejected, removed, postedToday };
    })(),
  ]);
  const articleIds = [...new Set(comments.map((comment) => String(comment.articleId)))];
  const articleDocs = await collections.articles
    .find({ _id: { $in: articleIds.filter(ObjectId.isValid).map((id) => new ObjectId(id)) } })
    .project({ slug: 1, title: 1 })
    .toArray();
  const articlesById = new Map(articleDocs.map((article) => [String(article._id), article]));
  return (
    <section className="compose">
      <p className="kicker">Admin</p>
      <h1>Comment moderation</h1>
      <dl className="profile-stats">
        {Object.entries(stats).map(([key, value]) => (
          <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <div className="comment-admin-list">
        {comments.map((comment) => (
          <article className="comment-admin-row" key={String(comment._id)}>
            <strong>{comment.status}</strong>
            <p>{comment.content}</p>
            <span>{new Date(comment.createdAt).toLocaleString()}</span>
            <CommentModerationActions commentId={String(comment._id)} status={comment.status} />
            {articlesById.get(String(comment.articleId)) && (
              <Link href={"/article/" + articlesById.get(String(comment.articleId))?.slug + "#comment-" + String(comment._id)}>
                View article
              </Link>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
