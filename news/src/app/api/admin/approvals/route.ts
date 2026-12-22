import { collections, connect } from "@/lib/db";
import { requireAdmin, isResponse, err } from "@/lib/notifications/http";
import { privateJson } from "@/lib/invitationHttp";
import { boundedInteger } from "@/lib/apiParams";

const STATUSES = ["draft", "pending", "approved", "changes_requested", "published"] as const;
const SOURCE_TYPES = ["staff", "rss", "web-story"] as const;
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function statusFilter(status: string) {
  switch (status) {
    case "all":
      return {
        $or: [
          {
            "review.status": {
              $in: ["draft", "pending_review", "under_review", "submitted", "pending", "approved", "changes_requested", "published", "scheduled"],
            },
          },
          {
            "review.status": { $exists: false },
            status: { $in: ["draft", "pending", "approved", "changes_requested", "published", "scheduled"] },
          },
        ],
      };
    case "draft":
      return {
        $or: [
          { "review.status": "draft" },
          { "review.status": { $exists: false }, status: "draft" },
        ],
      };
    case "pending":
      return {
        $or: [
          { "review.status": { $in: ["pending_review", "under_review", "submitted", "pending"] } },
          { "review.status": { $exists: false }, status: "pending" },
        ],
      };
    case "approved":
      return {
        $or: [
          { "review.status": "approved" },
          { "review.status": { $exists: false }, status: "approved" },
        ],
      };
    case "changes_requested":
      return {
        $or: [
          { "review.status": "changes_requested" },
          { "review.status": { $exists: false }, status: "changes_requested" },
        ],
      };
    case "published":
      return {
        $or: [
          { "review.status": { $in: ["published", "scheduled"] } },
          { "review.status": { $exists: false }, status: "published" },
        ],
      };
    default:
      return {};
  }
}

function approvalStatus(article: Record<string, unknown>): string {
  const review = article.review as Record<string, unknown> | undefined;
  const status = String(review?.status ?? article.status ?? "");
  if (["pending_review", "under_review", "submitted", "pending"].includes(status)) return "pending";
  if (status === "scheduled" || status === "published") return "published";
  return STATUSES.includes(status as (typeof STATUSES)[number]) ? status : "draft";
}

function approvalView(article: Record<string, unknown>) {
  const review = article.review as Record<string, unknown> | undefined;
  return {
    id: String(article._id),
    slug: String(article.slug ?? ""),
    title: String(article.title ?? ""),
    dek: String(article.dek ?? ""),
    author: String(article.author ?? ""),
    section: String(article.section ?? ""),
    articleType: String(article.articleType ?? "news"),
    sourceType: SOURCE_TYPES.includes(article.sourceType as (typeof SOURCE_TYPES)[number])
      ? article.sourceType
      : "staff",
    approvalStatus: approvalStatus(article),
    reviewNote: String(article.reviewNote ?? review?.feedback ?? ""),
    submittedAt: review?.submittedAt ?? null,
    reviewedAt: article.reviewedAt ?? review?.reviewCompletedAt ?? null,
    publishedAt: article.publishedAt ?? null,
  };
}

export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  try {
    await connect();
    const url = new URL(request.url);
    const page = boundedInteger(url.searchParams.get("page"), 1, 1, 1_000_000);
    const pageSize = boundedInteger(url.searchParams.get("pageSize"), 25, 1, 100);
    const status = url.searchParams.get("status") ?? "pending";
    const beat = url.searchParams.get("beat")?.trim().slice(0, 80);
    const sourceType = url.searchParams.get("sourceType");
    const search = url.searchParams.get("search")?.trim().slice(0, 120);
    if (status !== "all" && !STATUSES.includes(status as (typeof STATUSES)[number])) {
      return err("Choose a valid approval status.", 400);
    }
    if (sourceType && !SOURCE_TYPES.includes(sourceType as (typeof SOURCE_TYPES)[number])) {
      return err("Choose a valid source type.", 400);
    }

    const clauses: Record<string, unknown>[] = [];
    clauses.push(statusFilter(status));
    if (beat) clauses.push({ section: beat });
    if (sourceType === "staff") {
      clauses.push({ $or: [{ sourceType: "staff" }, { sourceType: { $exists: false } }] });
    } else if (sourceType) {
      clauses.push({ sourceType });
    }
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: "i" };
      clauses.push({ $or: [{ title: regex }, { author: regex }, { slug: regex }] });
    }
    const filter = clauses.length ? { $and: clauses } : {};
    const [total, articles] = await Promise.all([
      collections.articles.countDocuments(filter),
      collections.articles
        .find(filter, {
          projection: {
            body: 0,
            lead: 0,
            "review.reviewedBy": 0,
            reviewedBy: 0,
          },
        })
        .sort({ "review.submittedAt": -1, publishedAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);
    return privateJson({
      approvals: articles.map((article) => approvalView(article)),
      pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch {
    return privateJson({ error: "Couldn't load the approvals queue." }, { status: 503 });
  }
}
