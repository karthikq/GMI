import { ObjectId } from "mongodb";
import { requireAdmin, isResponse } from "@/lib/notifications/http";
import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import { collections } from "@/lib/db";
import { approveSubmission } from "@/lib/reviewService";
import { recordAdminAction } from "@/lib/adminAudit";

export async function POST(request: Request) {
  if (!isSameOriginJsonPost(request)) return privateJson({ error: "Request rejected." }, { status: 403 });
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  const body = await readSmallJson(request);
  if (!body || !Array.isArray(body.articleIds) || body.articleIds.length < 1 || body.articleIds.length > 100) {
    return privateJson({ error: "Provide between 1 and 100 article IDs." }, { status: 400 });
  }
  const ids = [...new Set(body.articleIds)];
  if (ids.some((id) => typeof id !== "string" || !ObjectId.isValid(id))) {
    return privateJson({ error: "Every article ID must be a valid identifier." }, { status: 400 });
  }

  const results = [];
  const actor = { id: admin.id, role: admin.role, name: admin.name, email: admin.email };
  for (const id of ids as string[]) {
    let result;
    try {
      result = await approveSubmission(id, actor);
    } catch {
      results.push({ id, ok: false, error: "Approval failed." });
      continue;
    }
    if ("error" in result) {
      results.push({ id, ok: false, error: result.error });
      continue;
    }
    try {
      const at = new Date();
      await collections.articles.updateOne(
        { _id: new ObjectId(id) },
        { $set: { reviewedBy: new ObjectId(admin.id), reviewedAt: at, reviewNote: "" } },
      );
      await recordAdminAction({
        actor: { id: admin.id, name: admin.name, role: admin.role },
        action: "approval.approve",
        targetType: "article",
        targetId: id,
        details: { bulk: true },
      });
      results.push({ id, ok: true, slug: result.slug, published: result.published });
    } catch {
      results.push({
        id,
        ok: true,
        slug: result.slug,
        published: result.published,
        auditLogged: false,
        warning: "Decision applied, but its admin audit record could not be saved.",
      });
    }
  }
  const succeeded = results.filter((result) => result.ok).length;
  const auditFailures = results.filter((result) => result.ok && result.auditLogged === false).length;
  return privateJson(
    {
      ok: succeeded === results.length && auditFailures === 0,
      approved: succeeded,
      failed: results.length - succeeded,
      auditFailures,
      results,
    },
    { status: succeeded === results.length && auditFailures === 0 ? 200 : 207 },
  );
}
