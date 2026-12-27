import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { err, isResponse, readJson, requireUser } from "@/lib/notifications/http";
import { collections, connect } from "@/lib/db";
import { authorSlug } from "@/lib/text";
import {
  articleCommentAccess,
  commentVisibilityFilter,
  commentSettings,
  createComment,
  plainText,
  resolveArticle,
} from "@/lib/comments";
import { canUserComment } from "@/lib/commentPolicy";
import { enqueueArticleCommentNotification } from "@/lib/notifications/articleComments";

export async function GET(
  request: Request,
  context: { params: Promise<{ articleId: string }> },
) {
  const { articleId } = await context.params;
  const article = await resolveArticle(articleId);
  if (!article || !(await articleCommentAccess(article))) {
    return err("Article not found or not accessible.", 404);
  }
  await connect();
  const settings = await commentSettings();
  if (article.commentsEnabled === false || settings.enabled === false) {
    return Response.json({ comments: [], commentsEnabled: false, nextCursor: null, total: article.commentCount ?? 0 });
  }
  const url = new URL(request.url);
  const viewer = await getSessionUser();
  const sort = url.searchParams.get("sort") ?? "relevant";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 10, 1), 50);
  const cursor = url.searchParams.get("cursor");

  const filter: Record<string, unknown> = {
    articleId: article._id,
    parentId: null,
    deletedAt: null,
    $or: commentVisibilityFilter(viewer),
  };
  if (cursor && ObjectId.isValid(cursor)) {
    filter.createdAt = { $lt: new Date(cursor) };
  }
  let sortDoc: Record<string, 1 | -1>;
  if (sort === "newest") sortDoc = { isPinned: -1, createdAt: -1, _id: -1 };
  else if (sort === "oldest") sortDoc = { isPinned: -1, createdAt: 1, _id: 1 };
  else if (sort === "liked") sortDoc = { isPinned: -1, upvoteCount: -1, createdAt: -1, _id: -1 };
  else sortDoc = { isPinned: -1, upvoteCount: -1, createdAt: -1, _id: -1 };

  const [docs, total] = await Promise.all([
    collections.articleComments
      .find(filter)
      .sort(sortDoc)
      .limit(limit + 1)
      .toArray(),
    collections.articleComments.countDocuments({
      articleId: article._id,
      deletedAt: null,
      status: "approved",
    }),
  ]);
  const hasMore = docs.length > limit;
  const comments = docs.slice(0, limit);

  const userIds = [...new Set(comments.map((comment) => String(comment.userId)))];
  const users = await collections.users
    .find({ _id: { $in: userIds.map((id) => new ObjectId(id)) } })
    .project({ name: 1, username: 1, picture: 1, avatar: 1, role: 1 })
    .toArray();
  const byId = new Map(users.map((user) => [String(user._id), user]));
  const payload = comments.map((comment) => {
    const user = byId.get(String(comment.userId));
    const name = String(user?.name ?? "Reader");
    const role = String(user?.role ?? "reader");
    const username = typeof user?.username === "string" ? user.username.trim() : "";
    const hasPublicProfile = ["admin", "editor", "journalist", "editorial"].includes(role.toLowerCase());
    return {
      ...comment,
      id: String(comment._id),
      articleId: String(comment.articleId),
      userId: undefined,
      author: {
        id: String(comment.userId),
        name,
        picture: user?.picture ?? user?.avatar ?? null,
        role,
        ...(hasPublicProfile ? { profileSlug: username || authorSlug(name) } : {}),
      },
    };
  });
  const last = comments.at(-1);
  return Response.json({
    comments: payload,
    commentsEnabled: true,
    nextCursor: hasMore && last ? last.createdAt.toISOString() : null,
    total,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ articleId: string }> },
) {
  const { articleId } = await context.params;
  const user = await requireUser();
  if (isResponse(user)) return user;
  const article = await resolveArticle(articleId);
  if (!article || !(await articleCommentAccess(article))) {
    return err("Article not found or not accessible.", 404);
  }
  if (!canUserComment(user)) {
    return err("Please subscribe to comment on this article.", 403);
  }
  await connect();
  const settings = await commentSettings();
  if (article.commentsEnabled === false || settings.enabled === false) {
    return err("Comments are disabled for this article.", 403);
  }
  const body = await readJson(request) as Record<string, unknown> | null;
  try {
    const comment = await createComment({
      article,
      user,
      content: plainText(body?.content, Number(settings.maxLength) || 2000),
    });
    if (comment.status === "approved") {
      try {
        await enqueueArticleCommentNotification(comment._id);
      } catch (error) {
        console.error("[notifications] Could not process article comment notification:", error);
      }
    }
    return Response.json({
      comment: { ...comment, id: String(comment._id) },
      status: comment.status,
      pendingApproval: comment.status === "pending",
    }, { status: 201 });
  } catch (error) {
    const status = error instanceof Error && "status" in error
      ? Number((error as Error & { status: number }).status)
      : 400;
    return err(error instanceof Error ? error.message : "Could not post comment.", status);
  }
}
