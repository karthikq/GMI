// Targeted in-app notifications for the editorial workflow — one
// NotificationDoc per event (deduped on meta.reviewKey) plus one inbox row
// per recipient, so retries can never double-notify. Uses the same
// notifications/userNotifications pair the campaign engine writes.
import { ObjectId } from "mongodb";
import { collections, connect } from "./db";
import { categoryAllows, defaultPreferences, getPreferences, prefKeyForUser } from "./notifications/preferences";
import type { NotificationDoc } from "./notifications/types";

export type ReviewNotice = {
  // Stable dedupe key — e.g. `submit:<articleId>:<rev>`. A retried transition
  // re-finds the same notification instead of creating a copy.
  key: string;
  title: string;
  body: string;
  url: string;
};

// Delivers an in-app notification to explicit accounts (the author, a
// reviewer, the desk's editors). Recipient preference gates apply: muted
// in-app channels and the SYSTEM category opt-out are honoured.
export async function notifyEditorialUsers(
  notice: ReviewNotice,
  userIds: (string | ObjectId)[],
): Promise<void> {
  const ids = [...new Set(userIds.map(String))].filter((id) => ObjectId.isValid(id));
  if (!ids.length) return;
  await connect();
  const now = new Date();

  const doc = (await collections.notifications.findOneAndUpdate(
    { "meta.reviewKey": notice.key },
    {
      $setOnInsert: {
        type: "SYSTEM",
        priority: "NORMAL",
        title: notice.title.slice(0, 120),
        body: notice.body.slice(0, 320),
        url: notice.url,
        tag: `rev-${notice.key.slice(-16)}`,
        meta: { kind: "editorial-review", reviewKey: notice.key },
        createdAt: now,
      },
    },
    { upsert: true, returnDocument: "after" },
  )) as NotificationDoc & { _id: ObjectId };
  if (!doc?._id) return;

  const writes = [];
  for (const id of ids) {
    const pref = await getPreferences(prefKeyForUser(id)).catch(() =>
      defaultPreferences(prefKeyForUser(id)),
    );
    if (pref.channels?.inapp === false) continue;
    if (!categoryAllows(pref, "SYSTEM", "IN_APP")) continue;
    writes.push({
      updateOne: {
        filter: { userId: new ObjectId(id), notificationId: doc._id },
        update: {
          $setOnInsert: {
            userId: new ObjectId(id),
            notificationId: doc._id,
            createdAt: now,
          },
        },
        upsert: true,
      },
    });
  }
  if (writes.length) {
    await collections.userNotifications.bulkWrite(writes, { ordered: false });
  }
}

// Editors and admins who may review a desk — recipients for "new submission"
// notices. Editors with an empty desk list cover every desk.
export async function reviewersForDesk(desk: string): Promise<{ id: string; role: string; name?: string }[]> {
  await connect();
  const users = await collections.users
    .find({ role: { $in: ["admin", "editor", "editorial"] } }, { projection: { role: 1, desks: 1, name: 1 } })
    .toArray();
  return users
    .filter(
      (user) =>
        user.role === "admin" ||
        !Array.isArray(user.desks) ||
        user.desks.length === 0 ||
        user.desks.includes(desk),
    )
    .map((user) => ({ id: String(user._id), role: String(user.role), name: user.name }));
}
