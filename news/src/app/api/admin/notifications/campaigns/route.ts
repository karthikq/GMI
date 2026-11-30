import {
  audit,
  err,
  isResponse,
  pageParams,
  readJson,
  requireAudiencePermission,
  requirePermission,
  str,
} from "@/lib/notifications/http";
import { createCampaign, sanitizeCampaignInput } from "@/lib/notifications/engine";
import { fetchCampaignPage } from "@/lib/notifications/queries";
import { canTargetAudience } from "@/lib/notifications/permissions";

// GET /api/admin/notifications/campaigns?status=&type=&q=&page=&limit=
export async function GET(request: Request) {
  const user = await requirePermission("view");
  if (isResponse(user)) return user;
  const { url, page } = pageParams(request);
  try {
    return Response.json(await fetchCampaignPage({
      status: str(url.searchParams.get("status"), 30),
      type: str(url.searchParams.get("type"), 40),
      q: str(url.searchParams.get("q"), 120),
      page,
    }));
  } catch {
    return err("Could not load campaigns.", 500);
  }
}

// POST /api/admin/notifications/campaigns — create a draft (or submit for
// approval when the role can't approve its own campaigns).
export async function POST(request: Request) {
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const input = body ? sanitizeCampaignInput(body) : { error: "Invalid campaign payload." };
  if ("error" in input) return err(input.error);
  const gate = await requireAudiencePermission(input.audience);
  if (isResponse(gate)) return gate;
  const submit = str(body?.submit) === "approval";
  // Breaking/urgent and global sends need approval unless the role can
  // self-approve. Journalists submit for editor/admin review.
  const needsApproval =
    submit || input.priority === "URGENT" || !canSelfApprove(input.audience, gate.role);
  const result = await createCampaign(input, {
    id: gate.id,
    email: gate.email,
    name: gate.name,
  }, { status: needsApproval ? "PENDING_APPROVAL" : "DRAFT" });
  if ("error" in result) return err(result.error);
  await audit(gate, "notify.campaign.create", result.id, input.name);
  return Response.json(result, { status: 201 });
}

function canSelfApprove(audience: unknown, role: string | undefined): boolean {
  return canTargetAudience(role as never, audience as never) &&
    (role === "admin" || role === "editor");
}
