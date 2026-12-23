// Resolves an AudienceSpec into concrete recipients: authenticated user ids
// plus anonymous install ids. All resolution happens here, server-side —
// clients only ever send the spec.
import { ObjectId } from "mongodb";
import { collections, connect } from "../db";
import type { AudienceSpec } from "./types";

export type ResolvedAudience = {
  userIds: ObjectId[];
  anonIds: string[];
  // Descriptive counts for the composer estimate — subscriptions resolved
  // separately since one reader can carry several devices.
  summary: string;
};

const MAX_RECIPIENTS = 50_000;
const DAY = 86_400_000;

async function usersWhere(filter: Record<string, unknown>): Promise<ObjectId[]> {
  const docs = await collections.users
    .find(filter, { projection: { _id: 1 } })
    .limit(MAX_RECIPIENTS)
    .toArray();
  return docs.map((doc) => doc._id as ObjectId);
}

async function subsWhere(
  filter: Record<string, unknown>,
  includeInactive = false,
): Promise<{ userIds: ObjectId[]; anonIds: string[] }> {
  const docs = await collections.pushSubscriptions
    .find(
      {
        status: includeInactive
          ? { $in: ["active", "expired", "deactivated"] }
          : "active",
        ...filter,
      },
      { projection: { userId: 1, anonId: 1 } },
    )
    .limit(MAX_RECIPIENTS)
    .toArray();
  const userIds = new Set<string>();
  const anonIds = new Set<string>();
  for (const doc of docs) {
    // A malformed userId (legacy string, "undefined", etc.) must not abort the
    // whole audience — fall back to the device's anonymous id instead.
    if (doc.userId && ObjectId.isValid(String(doc.userId))) userIds.add(String(doc.userId));
    else if (doc.anonId) anonIds.add(doc.anonId);
  }
  return {
    userIds: [...userIds].map((id) => new ObjectId(id)),
    anonIds: [...anonIds],
  };
}

export async function resolveAudience(spec: AudienceSpec): Promise<ResolvedAudience> {
  await connect();
  const days = Math.min(Math.max(Number(spec.days) || 30, 1), 365);

  switch (spec.kind) {
    case "all-push": {
      const { userIds, anonIds } = await subsWhere({}, true);
      return {
        userIds,
        anonIds,
        summary: "Readers with current or previously opted-in browser subscriptions",
      };
    }
    case "all-users": {
      const userIds = await usersWhere({});
      return { userIds, anonIds: [], summary: "Every registered reader" };
    }
    case "anonymous": {
      const { anonIds } = await subsWhere({ $or: [{ userId: null }, { userId: { $exists: false } }] });
      return { userIds: [], anonIds, summary: "Anonymous browser subscribers" };
    }
    case "authenticated": {
      const userIds = await usersWhere({});
      return { userIds, anonIds: [], summary: "Signed-in readers" };
    }
    case "free": {
      const userIds = await usersWhere({ $or: [{ plan: "free" }, { plan: { $exists: false } }] });
      return { userIds, anonIds: [], summary: "Free-plan readers" };
    }
    case "premium": {
      const userIds = await usersWhere({ plan: { $in: ["premium", "premium-plus"] } });
      return { userIds, anonIds: [], summary: "Premium readers" };
    }
    case "desks": {
      const desks = (spec.desks ?? []).map(String).filter(Boolean);
      if (!desks.length) return { userIds: [], anonIds: [], summary: "No desks selected" };
      // Preference docs for both accounts and anonymous installs.
      const prefs = await collections.notificationPreferences
        .find({ desks: { $in: desks } }, { projection: { _id: 1 } })
        .limit(MAX_RECIPIENTS)
        .toArray();
      const userIds: ObjectId[] = [];
      const anonIds: string[] = [];
      for (const pref of prefs) {
        const key = String(pref._id);
        if (key.startsWith("user:") && ObjectId.isValid(key.slice(5))) {
          userIds.push(new ObjectId(key.slice(5)));
        } else if (key.startsWith("anon:")) {
          anonIds.push(key.slice(5));
        }
      }
      return { userIds, anonIds, summary: `Readers following ${desks.join(", ")}` };
    }
    case "newsletter": {
      const letterId = String(spec.letterId ?? "");
      if (!letterId) return { userIds: [], anonIds: [], summary: "No newsletter selected" };
      const subs = await collections.subscribers
        .find({ letters: letterId }, { projection: { email: 1 } })
        .limit(MAX_RECIPIENTS)
        .toArray();
      const userIds = await usersWhere({ email: { $in: subs.map((sub) => sub.email) } });
      return { userIds, anonIds: [], summary: `Subscribers of ${letterId}` };
    }
    case "users": {
      const ids = (spec.userIds ?? []).filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
      const emails = (spec.emails ?? []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
      const byEmail = emails.length ? await usersWhere({ email: { $in: emails } }) : [];
      return { userIds: [...ids, ...byEmail], anonIds: [], summary: "Selected readers" };
    }
    case "active": {
      const since = new Date(Date.now() - days * DAY);
      const rows = await collections.reads
        .find({ readAt: { $gte: since } }, { projection: { userId: 1 } })
        .limit(MAX_RECIPIENTS)
        .toArray();
      const unique = [...new Set(rows.map((row) => String(row.userId)))].map((id) => new ObjectId(id));
      return { userIds: unique, anonIds: [], summary: `Readers active in the last ${days} days` };
    }
    case "inactive": {
      const since = new Date(Date.now() - days * DAY);
      const [recent, ever] = await Promise.all([
        collections.reads.find({ readAt: { $gte: since } }, { projection: { userId: 1 } }).toArray(),
        collections.reads.find({}, { projection: { userId: 1 } }).limit(MAX_RECIPIENTS).toArray(),
      ]);
      const recentSet = new Set(recent.map((row) => String(row.userId)));
      const unique = [...new Set(ever.map((row) => String(row.userId)))]
        .filter((id) => !recentSet.has(id))
        .map((id) => new ObjectId(id));
      return { userIds: unique, anonIds: [], summary: `Readers inactive for ${days}+ days` };
    }
    case "test":
      return { userIds: [], anonIds: [], summary: "Test send" };
    default:
      return { userIds: [], anonIds: [], summary: "Unknown audience" };
  }
}

// Estimate for the composer: unique readers vs eligible device subscriptions.
export async function estimateAudience(spec: AudienceSpec): Promise<{ users: number; subscriptions: number; summary: string }> {
  const { userIds, anonIds, summary } = await resolveAudience(spec);
  const userSet = new Set(userIds.map(String));
  const subscriptions = await collections.pushSubscriptions.countDocuments({
    status: "active",
    $or: [
      { userId: { $in: userIds } },
      { anonId: { $in: anonIds } },
    ],
  });
  void userSet;
  return { users: userIds.length + anonIds.length, subscriptions, summary };
}
