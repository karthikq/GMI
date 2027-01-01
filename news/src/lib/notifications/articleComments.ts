import { ObjectId } from "mongodb";
import { client, collections, connect } from "../db";
import { plainText } from "../comments";
import { articleCommentNotificationTitle } from "./articleCommentText";
import { commentNotificationRecipientId } from "./articleCommentRecipient";
import { enqueueJob, queueArticleCommentPush } from "./engine";
import { getPreferences, prefKeyForUser } from "./preferences";
import type {
  ArticleCommentNotificationActorDoc,
  ArticleCommentNotificationEventDoc,
  NotificationDoc,
} from "./types";

type ArticleComment = {
  _id: ObjectId;
  articleId: ObjectId;
  userId: ObjectId;
  parentId?: ObjectId | null;
  content: string;
  status: string;
  moderatedAt?: Date | null;
  deletedAt?: Date | null;
  createdAt: Date;
};

type ArticleDoc = {
  _id: ObjectId;
  title?: string;
  slug?: string;
  authorId?: ObjectId | string;
  createdBy?: string;
  publishedAt?: Date;
  status?: string;
};

export async function enqueueArticleCommentNotification(commentId: ObjectId): Promise<void> {
  const result = await enqueueJob({
    kind: "article-comment",
    idempotencyKey: `article-comment:${String(commentId)}`,
    runAt: new Date(),
    payload: { commentId },
  });
  if ("error" in result) throw new Error(result.error);
  const delivered = await notifyArticleCommentAuthor(commentId);
  if ("error" in delivered) {
    throw new Error(`Notification queued for retry; immediate delivery failed: ${delivered.error}`);
  }
}

export async function notifyArticleCommentAuthor(
  commentId: ObjectId,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  const comment = (await collections.articleComments.findOne({
    _id: commentId,
    status: "approved",
    deletedAt: null,
  })) as ArticleComment | null;
  if (!comment) return { ok: true };

  const article = (await collections.articles.findOne({ _id: comment.articleId })) as ArticleDoc | null;
  if (!article || article.status && article.status !== "published") return { ok: true };
  if (article.publishedAt && article.publishedAt.getTime() > Date.now()) return { ok: true };
  const parentComment = comment.parentId
    ? await collections.articleComments.findOne({
        _id: comment.parentId,
        articleId: comment.articleId,
        deletedAt: null,
      })
    : null;
  if (comment.parentId && !parentComment) return { ok: true };
  const recipientUserId = commentNotificationRecipientId(
    article,
    parentComment ? String(parentComment.userId) : undefined,
  );
  if (!recipientUserId || !ObjectId.isValid(recipientUserId)) return { ok: true };

  const recipientId = new ObjectId(recipientUserId);
  if (recipientId.equals(comment.userId)) return { ok: true };
  const preference = await getPreferences(prefKeyForUser(recipientId));
  if (!preference.articleComments) return { ok: true };

  const authorAndActor = await collections.users
    .find({ _id: { $in: [recipientId, comment.userId] } })
    .project({ _id: 1, name: 1, picture: 1, avatar: 1 })
    .toArray();
  if (!authorAndActor.some((user) => String(user._id) === String(recipientId))) {
    return { ok: true };
  }
  const actor = authorAndActor.find((user) => String(user._id) === String(comment.userId));
  const displayName = plainText(actor?.name, 80) || "Reader";
  const avatar = typeof actor?.picture === "string"
    ? actor.picture
    : typeof actor?.avatar === "string" ? actor.avatar : null;
  const articleSlug = typeof article.slug === "string" ? article.slug : "";
  if (!articleSlug) return { ok: true };
  const articleTitle = plainText(article.title, 180) || "your article";
  const excerpt = plainText(comment.content, 160);
  const now = new Date();
  const activityAt = comment.moderatedAt ?? comment.createdAt;

  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const session = client.startSession();
      try {
        let notificationId: ObjectId | null = null;
        let restoreEvent = false;
        await session.withTransaction(async () => {
          notificationId = null;
          restoreEvent = false;
          const event = await collections.notificationEvents.findOne(
            { recipientId, commentId, type: "ARTICLE_COMMENT" },
            { session },
          );
          if (event) {
            notificationId = event.notificationId;
            restoreEvent = !event.visible;
            await collections.notifications.updateOne(
              { _id: event.notificationId, type: "ARTICLE_COMMENT" },
              { $set: { recipientId } },
              { session },
            );
            return;
          }

          let notification = await collections.notifications.findOne(
            { recipientId, articleId: article._id, type: "ARTICLE_COMMENT", read: false },
            { session },
          );
          if (!notification) {
            const inserted = await collections.notifications.insertOne(
              {
                type: "ARTICLE_COMMENT",
                priority: "NORMAL",
                recipientId,
                title: `${displayName} commented on your article`,
                body: "1 new comment",
                url: `/article/${encodeURIComponent(articleSlug)}?comment=${commentId}#comments`,
                articleId: article._id,
                articleTitle,
                articleSlug,
                groupKey: `article_comment:${recipientId}:${article._id}`,
                isGrouped: true,
                commentCount: 0,
                uniqueActorCount: 0,
                recentActors: [],
                latestCommentId: commentId,
                latestCommentExcerpt: excerpt,
                latestActorId: comment.userId,
                read: false,
                version: 0,
                createdAt: activityAt,
                updatedAt: now,
                lastActivityAt: activityAt,
                hidden: false,
              } as NotificationDoc,
              { session },
            );
            notification = { _id: inserted.insertedId } as NotificationDoc & { _id: ObjectId };
            await collections.userNotifications.insertOne(
              {
                userId: recipientId,
                notificationId: inserted.insertedId,
                createdAt: activityAt,
              },
              { session },
            );
          }
          notificationId = notification._id;

          await collections.notificationEvents.insertOne(
            {
              recipientId,
              notificationId,
              articleId: article._id,
              commentId,
              actorId: comment.userId,
              type: "ARTICLE_COMMENT",
              displayName,
              avatar,
              createdAt: activityAt,
              visible: true,
            } as ArticleCommentNotificationEventDoc,
            { session },
          );

          const membership = await collections.notificationActors.findOne(
            { notificationId, actorId: comment.userId },
            { session },
          );
          if (membership) {
            await collections.notificationActors.updateOne(
              { _id: membership._id },
              { $set: { displayName, avatar }, $max: { lastActivityAt: activityAt } },
              { session },
            );
          } else {
            await collections.notificationActors.insertOne(
              {
                notificationId,
                actorId: comment.userId,
                displayName,
                avatar,
                lastActivityAt: activityAt,
              } as ArticleCommentNotificationActorDoc,
              { session },
            );
          }

          const actors = await collections.notificationActors
            .find({ notificationId }, { session })
            .sort({ lastActivityAt: -1 })
            .limit(3)
            .toArray();
          const commentCount = (notification.commentCount ?? 0) + 1;
          const uniqueActorCount =
            (notification.uniqueActorCount ?? 0) + (membership ? 0 : 1);
          const recentActors = actors.map((row) => ({
            userId: row.actorId,
            displayName: row.displayName,
            avatar: row.avatar,
          }));
          const title = articleCommentNotificationTitle(
            commentCount,
            uniqueActorCount,
            recentActors,
            Boolean(comment.parentId),
          );
          const isLatest = !notification.lastActivityAt ||
            activityAt.getTime() >= notification.lastActivityAt.getTime();
          await collections.notifications.updateOne(
            { _id: notificationId, read: false },
            {
              $set: {
                title,
                body: `${commentCount} new ${commentCount === 1 ? "comment" : "comments"}`,
                articleTitle,
                articleSlug,
                recentActors,
                updatedAt: now,
                hidden: false,
                ...(isLatest
                  ? {
                      latestCommentId: commentId,
                      latestCommentExcerpt: excerpt,
                      latestActorId: comment.userId,
                      url: `/article/${encodeURIComponent(articleSlug)}?comment=${commentId}#comments`,
                    }
                  : {}),
              },
              $inc: { commentCount: 1, uniqueActorCount: membership ? 0 : 1, version: 1 },
              $max: { lastActivityAt: activityAt },
            },
            { session },
          );
          await collections.userNotifications.updateOne(
            { notificationId, userId: recipientId },
            { $max: { createdAt: activityAt }, $unset: { dismissedAt: "" } },
            { session },
          );
        });

        if (restoreEvent && notificationId) {
          await restoreCommentEvent(notificationId, commentId);
        }
        if (notificationId) {
          await queueArticleCommentPush(notificationId, recipientId, commentId);
        }
        return { ok: true };
      } catch (error) {
        if ((error as { code?: number }).code === 11000 && attempt < 2) continue;
        throw error;
      } finally {
        await session.endSession();
      }
    }
    return { error: "Could not safely group this comment notification." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Comment notification failed." };
  }
}

async function restoreCommentEvent(notificationId: ObjectId, commentId: ObjectId): Promise<void> {
  await reconcileArticleCommentGroup(notificationId, { commentId, visible: true });
}

export async function reconcileArticleCommentNotification(commentId: ObjectId): Promise<void> {
  await connect();
  const events = await collections.notificationEvents
    .find({ commentId, type: "ARTICLE_COMMENT", visible: true })
    .toArray();
  for (const event of events) {
    await reconcileArticleCommentGroup(event.notificationId, { commentId, visible: false });
  }
}

export async function refreshArticleCommentNotification(commentId: ObjectId): Promise<void> {
  await connect();
  const events = await collections.notificationEvents
    .find({ commentId, type: "ARTICLE_COMMENT", visible: true })
    .toArray();
  for (const event of events) {
    await reconcileArticleCommentGroup(event.notificationId);
  }
}

async function reconcileArticleCommentGroup(
  notificationId: ObjectId,
  eventChange?: { commentId: ObjectId; visible: boolean },
): Promise<void> {
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      if (eventChange) {
        await collections.notificationEvents.updateOne(
          {
            notificationId,
            commentId: eventChange.commentId,
            type: "ARTICLE_COMMENT",
          },
          { $set: { visible: eventChange.visible } },
          { session },
        );
      }
      await reconcileArticleCommentGroupInSession(notificationId, session);
    });
  } finally {
    await session.endSession();
  }
}

async function reconcileArticleCommentGroupInSession(
  notificationId: ObjectId,
  session: import("mongodb").ClientSession,
): Promise<void> {
  const now = new Date();
  const [count, latest, actorRows] = await Promise.all([
    collections.notificationEvents.countDocuments(
      { notificationId, visible: true },
      { session },
    ),
    collections.notificationEvents
      .find({ notificationId, visible: true }, { session })
      .sort({ createdAt: -1, _id: -1 })
      .limit(1)
      .toArray(),
    collections.notificationEvents
      .aggregate<{
        _id: ObjectId;
        displayName: string;
        avatar: string | null;
        lastActivityAt: Date;
      }>([
        { $match: { notificationId, visible: true } },
        { $sort: { createdAt: -1, _id: -1 } },
        {
          $group: {
            _id: "$actorId",
            displayName: { $first: "$displayName" },
            avatar: { $first: "$avatar" },
            lastActivityAt: { $first: "$createdAt" },
          },
        },
        { $sort: { lastActivityAt: -1 } },
      ], { session })
      .toArray(),
  ]);
  const uniqueActorCount = actorRows.length;
  const recentActors = actorRows.slice(0, 3).map((actor) => ({
    userId: actor._id,
    displayName: actor.displayName,
    avatar: actor.avatar,
  }));
  const latestEvent = latest[0];
  const latestComment = latestEvent
    ? await collections.articleComments.findOne({
        _id: latestEvent.commentId,
        status: "approved",
        deletedAt: null,
      }, { session })
    : null;
  const notification = await collections.notifications.findOne(
    { _id: notificationId },
    { session },
  );
  if (!notification || notification.type !== "ARTICLE_COMMENT") return;
  const title = count
    ? articleCommentNotificationTitle(
        count,
        uniqueActorCount,
        recentActors,
        Boolean(latestComment?.parentId),
      )
    : notification.articleTitle
      ? `Comments on ${notification.articleTitle}`
      : "Article comments";

  await collections.notificationActors.deleteMany({ notificationId }, { session });
  if (actorRows.length) {
    await collections.notificationActors.insertMany(
      actorRows.map((actor) => ({
        notificationId,
        actorId: actor._id,
        displayName: actor.displayName,
        avatar: actor.avatar,
        lastActivityAt: actor.lastActivityAt,
      })) as ArticleCommentNotificationActorDoc[],
      { session },
    );
  }
  await collections.notifications.updateOne(
    { _id: notificationId },
    {
      $set: {
        title,
        body: `${count} new ${count === 1 ? "comment" : "comments"}`,
        commentCount: count,
        uniqueActorCount,
        recentActors,
        ...(latestEvent
          ? {
              latestCommentId: latestEvent.commentId,
              latestActorId: latestEvent.actorId,
              latestCommentExcerpt: plainText(latestComment?.content, 160),
              lastActivityAt: latestEvent.createdAt,
            }
          : {
              latestCommentExcerpt: "",
              lastActivityAt: now,
            }),
        updatedAt: now,
        hidden: count === 0,
      },
      $inc: { version: 1 },
      ...(count === 0
        ? { $unset: { latestCommentId: "", latestActorId: "" } }
        : {}),
    },
    { session },
  );
  if (count === 0) {
    await collections.userNotifications.updateMany(
      { notificationId },
      { $set: { dismissedAt: now } },
      { session },
    );
  } else {
    await collections.userNotifications.updateMany(
      { notificationId },
      { $unset: { dismissedAt: "" } },
      { session },
    );
  }
}
