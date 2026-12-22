import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { resolveEditorialAuthor } from "@/lib/queries";
import { storyOwnerFilter } from "@/lib/attribution";
import { err } from "@/lib/notifications/http";
import { privateJson } from "@/lib/invitationHttp";

const startOfUtcDay = (value: Date) =>
  new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));

function workflowStatus(article: Record<string, unknown>): string {
  const review = article.review as Record<string, unknown> | undefined;
  const status = String(review?.status ?? article.status ?? "");
  if (status === "pending_review" || status === "under_review" || status === "submitted" || status === "pending") {
    return "pending";
  }
  if (status === "scheduled" || status === "published") return "published";
  if (status === "approved") return "published";
  if (status === "changes_requested") return status;
  return status === "draft" ? "draft" : status;
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const current = await getSessionUser();
  if (!current) return err("Sign in to continue.", 401);
  const { slug: rawSlug } = await params;
  const slug = rawSlug.trim().toLowerCase();
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return err("Author not found.", 404);

  try {
    await connect();
    const author = await resolveEditorialAuthor(slug);
    if (!author) return err("Author not found.", 404);
    if (current.role !== "admin" && current.id !== author.userId) {
      return err("You don't have permission to view this dashboard.", 403);
    }

    const now = new Date();
    const firstDay = startOfUtcDay(now);
    firstDay.setUTCDate(firstDay.getUTCDate() - 6);
    const authorArticleFilter = {
      publishedAt: { $lte: now },
      attributionFlagged: { $ne: true },
      $or: [
        { authorId: author.userId },
        { authorIds: author.userId },
      ],
    };
    const [slugs, queue] = await Promise.all([
      collections.articles
        .find(authorArticleFilter, { projection: { slug: 1 } })
        .toArray(),
      collections.articles
        .find(
          {
            $and: [
              storyOwnerFilter(author.userId),
              {
                $or: [
                  { "review.status": { $in: ["draft", "pending_review", "under_review", "submitted", "changes_requested", "approved", "scheduled", "published"] } },
                  { status: { $in: ["draft", "pending", "changes_requested", "approved", "scheduled", "published"] } },
                ],
              },
            ],
          },
          { projection: { body: 0, lead: 0, "review.reviewedBy": 0, reviewedBy: 0 } },
        )
        .sort({ updatedAt: -1, publishedAt: -1 })
        .limit(100)
        .toArray(),
    ]);
    const dailyRows = slugs.length
      ? await collections.reads
          .aggregate<{ _id: string; readers: string[] }>([
            { $match: { slug: { $in: slugs.map((article) => article.slug) }, readAt: { $gte: firstDay, $lte: now } } },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m-%d", date: "$readAt", timezone: "UTC" } },
                readers: { $addToSet: "$userId" },
              },
            },
            { $project: { readers: { $size: "$readers" } } },
          ])
          .toArray()
      : [];
    const counts = new Map(dailyRows.map((row) => [row._id, Number(row.readers)]));
    const readership = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(firstDay);
      day.setUTCDate(day.getUTCDate() + index);
      const date = day.toISOString().slice(0, 10);
      return { date, readers: counts.get(date) ?? 0 };
    });

    return privateJson({
      readership,
      workflow: queue.map((article) => ({
        id: String(article._id),
        slug: article.slug,
        title: article.title,
        section: article.section,
        status: workflowStatus(article),
        updatedAt: article.updatedAt ?? article.review?.updatedAt ?? article.publishedAt ?? null,
        publishedAt: article.publishedAt ?? null,
        reviewNote: String(article.reviewNote ?? article.review?.feedback ?? "").slice(0, 500),
      })),
    });
  } catch {
    return err("Couldn't load the author dashboard.", 503);
  }
}
