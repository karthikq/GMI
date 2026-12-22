import { collections, connect } from "@/lib/db";
import { requireAdmin } from "@/lib/notifications/http";
import { privateJson } from "@/lib/invitationHttp";
import { isResponse } from "@/lib/notifications/http";
import { normalizeRole } from "@/lib/roles";
import { authorSlug } from "@/lib/text";
import { isAuthorBeat, normalizeBeatConfig } from "@/lib/authorBeats";
import { boundedInteger } from "@/lib/apiParams";

const EDITORIAL_ROLES = ["admin", "editor", "journalist", "editorial"];
const PUBLICATION_FILTER = (now: Date) => ({
  publishedAt: { $lte: now },
  $or: [{ "review.status": { $in: ["published", "scheduled"] } }, { status: "published" }],
});

export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  try {
    await connect();
    const url = new URL(request.url);
    const page = boundedInteger(url.searchParams.get("page"), 1, 1, 1_000_000);
    const pageSize = boundedInteger(url.searchParams.get("pageSize"), 50, 1, 100);
    const filter = { role: { $in: EDITORIAL_ROLES }, active: { $ne: false } };
    const [total, users] = await Promise.all([
      collections.users.countDocuments(filter),
      collections.users
        .find(filter, {
          projection: {
            name: 1,
            username: 1,
            role: 1,
            plan: 1,
            beat: 1,
            secondaryBeats: 1,
            beatConfig: 1,
            createdAt: 1,
          },
        })
        .sort({ name: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);
    const ids = users.map((user) => String(user._id));
    const articleRows = ids.length
      ? await collections.articles
          .find(
            {
              $and: [
                PUBLICATION_FILTER(new Date()),
                { attributionFlagged: { $ne: true } },
                {
                  $or: [
                    { authorId: { $in: ids } },
                    { authorIds: { $in: ids } },
                  ],
                },
              ],
            },
            { projection: { authorId: 1, authorIds: 1 } },
          )
          .toArray()
      : [];
    const counts = new Map(ids.map((id) => [id, 0]));
    for (const article of articleRows) {
      const credited = new Set([
        ...(typeof article.authorId === "string" ? [article.authorId] : []),
        ...(Array.isArray(article.authorIds)
          ? article.authorIds.filter((id): id is string => typeof id === "string")
          : []),
      ]);
      for (const id of credited) {
        if (counts.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return privateJson({
      authors: users.map((user) => ({
        id: String(user._id),
        name: String(user.name ?? ""),
        slug: String(user.username ?? authorSlug(String(user.name ?? ""))),
        role: normalizeRole(user.role, user.plan),
        beat: isAuthorBeat(user.beat) ? user.beat : "general",
        secondaryBeats: Array.isArray(user.secondaryBeats)
          ? user.secondaryBeats.filter((value): value is string => typeof value === "string")
          : [],
        beatConfig: normalizeBeatConfig(user.beatConfig),
        publishedCount: counts.get(String(user._id)) ?? 0,
        createdAt: user.createdAt ?? null,
      })),
      pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch {
    return privateJson({ error: "Couldn't load authors." }, { status: 503 });
  }
}
