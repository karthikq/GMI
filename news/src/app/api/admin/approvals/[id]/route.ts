import { ObjectId } from "mongodb";
import { requireAdmin, isResponse } from "@/lib/notifications/http";
import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import { collections } from "@/lib/db";
import { approveSubmission, requestChanges } from "@/lib/reviewService";
import { recordAdminAction } from "@/lib/adminAudit";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  if (!ObjectId.isValid(id)) return privateJson({ error: "Story not found." }, { status: 404 });
  try {
    const article = await collections.articles.findOne(
      { _id: new ObjectId(id) },
      { projection: { title: 1, dek: 1, author: 1, section: 1, sourceType: 1, articleType: 1, lead: 1, body: 1 } },
    );
    if (!article) return privateJson({ error: "Story not found." }, { status: 404 });
    const body = Array.isArray(article.body)
      ? article.body
          .filter((paragraph): paragraph is string => typeof paragraph === "string")
          .map((paragraph) => paragraph.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .slice(0, 5)
          .map((paragraph) => paragraph.slice(0, 800))
      : [];
    return privateJson({
      article: {
        id,
        title: String(article.title ?? ""),
        dek: String(article.dek ?? ""),
        author: String(article.author ?? ""),
        beat: String(article.section ?? ""),
        sourceType: String(article.sourceType ?? "staff"),
        articleType: String(article.articleType ?? "news"),
        lead: String(article.lead ?? "").slice(0, 1200),
        body,
      },
    });
  } catch {
    return privateJson({ error: "Couldn't load the story preview." }, { status: 503 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginJsonPost(request)) return privateJson({ error: "Request rejected." }, { status: 403 });
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  const { id } = await params;
  if (!ObjectId.isValid(id)) return privateJson({ error: "Story not found." }, { status: 404 });
  const body = await readSmallJson(request);
  if (!body) return privateJson({ error: "Invalid request." }, { status: 400 });
  const action = body.action;
  const reviewNote =
    typeof body.reviewNote === "string" ? body.reviewNote.trim().slice(0, 2000) : "";
  if (action !== "approve" && action !== "request_changes") {
    return privateJson({ error: "Choose approve or request_changes." }, { status: 400 });
  }
  if (action === "request_changes" && reviewNote.length < 10) {
    return privateJson({ error: "Tell the journalist what needs to change (10+ characters)." }, { status: 400 });
  }

  const actor = { id: admin.id, role: admin.role, name: admin.name, email: admin.email };
  let result;
  try {
    result =
      action === "approve"
        ? await approveSubmission(id, actor)
        : await requestChanges(id, reviewNote, actor);
  } catch {
    return privateJson({ error: "Couldn't update this approval." }, { status: 503 });
  }
  if ("error" in result) {
    const status = result.error === "Story not found." ? 404 : 409;
    return privateJson({ error: result.error }, { status });
  }
  try {
    const at = new Date();
    await collections.articles.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          reviewedBy: new ObjectId(admin.id),
          reviewedAt: at,
          reviewNote,
        },
      },
    );
    await recordAdminAction({
      actor: { id: admin.id, name: admin.name, role: admin.role },
      action: action === "approve" ? "approval.approve" : "approval.request_changes",
      targetType: "article",
      targetId: id,
      details: { noteProvided: Boolean(reviewNote) },
    });
    return privateJson({ ok: true, action, ...result });
  } catch {
    return privateJson(
      { error: "The review decision was applied, but its audit metadata could not be saved." },
      { status: 500 },
    );
  }
}
