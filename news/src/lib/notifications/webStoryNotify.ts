import { ObjectId } from "mongodb";
import { collections, connect } from "../db";
import { getFollowNotifySettings, type FollowDoc } from "../follows";
import { authorSlug } from "../queries";
import type { WebStory } from "../webStories";
import { createCampaign, queueCampaign, sanitizeCampaignInput } from "./engine";

const HOUR = 3_600_000;
const RECIPIENT_BATCH_SIZE = 2_000;

export async function notifyWebStoryFollowers(
  story: WebStory,
  now: Date,
): Promise<{ ok: true } | { error: string }> {
  await connect();
  if (story.followNotifiedAt) return { ok: true };

  const markDone = async () => {
    await collections.webStories.updateOne(
      { slug: story.slug, status: "published", followNotifiedAt: { $exists: false } },
      { $set: { followNotifiedAt: now } },
    );
  };
  const settings = await getFollowNotifySettings();
  if (!settings.enabled) {
    await markDone();
    return { ok: true };
  }

  const authorDoc = ObjectId.isValid(story.authorId)
    ? await collections.users.findOne(
        { _id: new ObjectId(story.authorId) },
        { projection: { username: 1, name: 1 } },
      )
    : null;
  const slug =
    typeof authorDoc?.username === "string" && authorDoc.username.trim()
      ? authorDoc.username.trim().toLowerCase()
      : authorSlug(story.authorName);
  const name =
    typeof authorDoc?.name === "string" && authorDoc.name.trim()
      ? authorDoc.name.trim()
      : story.authorName;
  if (!slug || settings.disabledAuthors.includes(slug)) {
    await markDone();
    return { ok: true };
  }

  if (settings.cooldownMinutes > 0) {
    const recent = await collections.notifications.findOne(
      {
        "meta.kind": { $in: ["author-follow", "web-story-follow"] },
        "meta.authorSlug": slug,
        createdAt: { $gt: new Date(now.getTime() - settings.cooldownMinutes * 60_000) },
      },
      { projection: { _id: 1 } },
    );
    if (recent) {
      await markDone();
      return { ok: true };
    }
  }

  const follows = (await collections.follows
    .find({ targetType: "author", targetId: slug })
    .toArray()) as unknown as FollowDoc[];
  const authorId = ObjectId.isValid(story.authorId) ? new ObjectId(story.authorId) : null;
  const recipients = new Map<string, Set<string>>();
  for (const follow of follows) {
    if (authorId?.equals(follow.userId)) continue;
    const channels = [
      ...(follow.notifications.inApp ? ["IN_APP"] : []),
      ...(follow.notifications.push ? ["WEB_PUSH"] : []),
    ];
    if (!channels.length) continue;
    const key = channels.join("+");
    const ids = recipients.get(key) ?? new Set<string>();
    ids.add(String(follow.userId));
    recipients.set(key, ids);
  }

  const image =
    /^https?:\/\//i.test(story.posters.portrait) || story.posters.portrait.startsWith("/")
      ? story.posters.portrait
      : undefined;
  for (const [channelKey, ids] of recipients) {
    const channels = channelKey.split("+") as ("IN_APP" | "WEB_PUSH")[];
    const userIds = [...ids];
    for (let offset = 0; offset < userIds.length; offset += RECIPIENT_BATCH_SIZE) {
      const batch = userIds.slice(offset, offset + RECIPIENT_BATCH_SIZE);
      const key = `${story.id}:${channelKey}:${Math.floor(offset / RECIPIENT_BATCH_SIZE)}`;
      const existing = await collections.notificationCampaigns.findOne({
        "meta.webStoryPublishKey": key,
      });
      if (existing) {
        if (existing.status === "DRAFT" || existing.status === "QUEUED") {
          const queued = await queueCampaign(String(existing._id), undefined);
          if ("error" in queued) return queued;
        }
        continue;
      }

      const input = sanitizeCampaignInput({
        name: `Web Story: ${story.title}`.slice(0, 120),
        type: "ARTICLE",
        priority: "NORMAL",
        content: {
          title: `New Web Story from ${name}`.slice(0, 120),
          body: story.title.slice(0, 320),
          ...(image ? { image } : {}),
          url: `/web-stories/${encodeURIComponent(story.slug)}/view`,
        },
        audience: { kind: "users", userIds: batch },
        channels,
        expiresAt: new Date(now.getTime() + 12 * HOUR),
        timeZone: "Asia/Kolkata",
        meta: {
          kind: "web-story-follow",
          webStorySlug: story.slug,
          webStoryPublishKey: key,
          authorSlug: slug,
        },
      });
      if ("error" in input) return input;
      input.meta = {
        kind: "web-story-follow",
        webStorySlug: story.slug,
        webStoryPublishKey: key,
        authorSlug: slug,
      };
      let campaign: Awaited<ReturnType<typeof createCampaign>>;
      try {
        campaign = await createCampaign(input, { id: story.authorId, name }, { source: "manual" });
      } catch (error) {
        if ((error as { code?: number })?.code !== 11000) throw error;
        const raced = await collections.notificationCampaigns.findOne({
          "meta.webStoryPublishKey": key,
        });
        if (!raced) throw error;
        if (raced.status === "DRAFT" || raced.status === "QUEUED") {
          const queued = await queueCampaign(String(raced._id), undefined);
          if ("error" in queued) return queued;
        }
        continue;
      }
      if ("error" in campaign) return campaign;
      const queued = await queueCampaign(campaign.id, undefined);
      if ("error" in queued) return queued;
    }
  }

  await markDone();
  return { ok: true };
}
