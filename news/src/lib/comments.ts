import { ObjectId, type Document, type Filter } from "mongodb";
import { collections, connect } from "./db";
import { getSessionUser, type SessionUser } from "./auth";
import { shouldRequireCommentApproval } from "./commentPolicy";

export type CommentStatus = "pending" | "approved" | "rejected" | "removed";
export type CommentDoc = Document & {
  articleId: ObjectId;
  userId: ObjectId;
  parentId: ObjectId | null;
  rootId: ObjectId | null;
  replyToUserId: ObjectId | null;
  content: string;
  status: CommentStatus;
  upvoteCount: number;
  downvoteCount: number;
  replyCount: number;
  reportCount: number;
  isPinned: boolean;
  isEdited: boolean;
  editedAt: Date | null;
  moderatedBy: ObjectId | null;
  moderationReason: string | null;
  moderatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

export const DEFAULT_COMMENT_SETTINGS = {
  enabled: true,
  moderation: "pre" as "pre" | "post",
  maxLength: 2000,
  maxReplyDepth: 2,
  blockedWords: [] as string[],
  perMinute: 5,
  perHour: 30,
  perReportHour: 10,
  allowLinks: true,
  requireVerifiedEmail: false,
};

export async function commentSettings() {
  await connect();
  const doc = await collections.commentSettings.findOne({ _id: "global" });
  return {
    ...DEFAULT_COMMENT_SETTINGS,
    ...(doc?.value && typeof doc.value === "object" ? doc.value : {}),
  };
}

export function plainText(value: unknown, max = 2000) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, max);
}

export function validObjectId(value: string) {
  return ObjectId.isValid(value);
}

export async function resolveArticle(articleId: string) {
  await connect();
  const filter: Filter<Document> = ObjectId.isValid(articleId)
    ? { $or: [{ _id: new ObjectId(articleId) }, { slug: articleId }] }
    : { slug: articleId };
  return collections.articles.findOne(filter);
}

export async function articleCommentAccess(article: Document) {
  if (article.publishedAt && new Date(article.publishedAt) > new Date()) return false;
  if (article.status && article.status !== "published") return false;
  return true;
}

export function effectiveModeration(article: Document, settings: Record<string, unknown>) {
  if (article.commentModeration === "pre") return "pre";
  if (article.commentModeration === "post") return "post";
  return settings.moderation === "post" ? "post" : "pre";
}

export async function requireCommentUser() {
  const user = await getSessionUser();
  return user;
}

export function commentVisibilityFilter(user: SessionUser | null) {
  if (!user) return [{ status: "approved" }];
  if (user.role === "admin" || user.role === "editor") {
    return [{ status: "approved" }, { status: "pending" }];
  }
  return [
    { status: "approved" },
    { status: "pending", userId: new ObjectId(user.id) },
  ];
}

export async function createComment(params: {
  article: Document;
  user: SessionUser;
  content: string;
  parentId?: ObjectId | null;
  replyToUserId?: ObjectId | null;
}) {
  await connect();
  const settings = await commentSettings();
  const content = plainText(params.content, Number(settings.maxLength) || 2000);
  if (!content) throw Object.assign(new Error("Write a comment before submitting."), { status: 400 });
  if (content.length > 2000) throw Object.assign(new Error("Comments can be at most 2,000 characters."), { status: 400 });

  const blocked = (settings.blockedWords as string[]).filter(Boolean).map((word) => word.toLowerCase());
  if (blocked.some((word) => content.toLowerCase().includes(word))) {
    throw Object.assign(new Error("Your comment contains blocked language."), { status: 400 });
  }
  if (!settings.allowLinks && /https?:\/\//i.test(content)) {
    throw Object.assign(new Error("Links are not allowed in comments."), { status: 400 });
  }
  if (settings.requireVerifiedEmail && !(params.user as unknown as { emailVerifiedAt?: Date }).emailVerifiedAt) {
    throw Object.assign(new Error("A verified email address is required."), { status: 403 });
  }

  let rootId: ObjectId | null = null;
  const parentId = params.parentId ?? null;
  if (parentId) {
    const parent = await collections.articleComments.findOne({ _id: parentId });
    if (!parent || String(parent.articleId) !== String(params.article._id)) {
      throw Object.assign(new Error("The comment thread was not found."), { status: 404 });
    }
    if (parent.status !== "approved" && String(parent.userId) !== params.user.id) {
      throw Object.assign(new Error("Replies are only allowed on visible comments."), { status: 403 });
    }
    rootId = parent.rootId ?? parent._id;
    const depth = rootId && String(rootId) === String(parent._id) ? 1 : 2;
    if (depth >= Number(settings.maxReplyDepth)) {
      throw Object.assign(new Error("Maximum reply depth reached."), { status: 400 });
    }
  }

  const recent = await collections.articleComments.countDocuments({
    articleId: params.article._id,
    userId: new ObjectId(params.user.id),
    createdAt: { $gte: new Date(Date.now() - 60 * 1000) },
  });
  if (recent >= Number(settings.perMinute)) {
    throw Object.assign(new Error("Please wait before posting another comment."), { status: 429 });
  }

  const status: CommentStatus = shouldRequireCommentApproval(
    params.user,
    effectiveModeration(params.article, settings),
  )
    ? "pending"
    : "approved";
  const now = new Date();
  const doc: CommentDoc = {
    articleId: params.article._id,
    userId: new ObjectId(params.user.id),
    parentId,
    rootId,
    replyToUserId: params.replyToUserId ?? (parentId ? null : null),
    content,
    status,
    upvoteCount: 0,
    downvoteCount: 0,
    replyCount: 0,
    reportCount: 0,
    isPinned: false,
    isEdited: false,
    editedAt: null,
    moderatedBy: null,
    moderationReason: null,
    moderatedAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  const result = await collections.articleComments.insertOne(doc);
  if (parentId) {
    await collections.articleComments.updateOne(
      { _id: parentId },
      { $inc: { replyCount: 1 }, $set: { updatedAt: now } },
    );
  }
  if (status === "approved") {
    await collections.articles.updateOne(
      { _id: params.article._id },
      { $inc: { commentCount: 1 } },
    );
  }
  return { ...doc, _id: result.insertedId };
}
