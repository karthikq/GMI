import { audit, err, isResponse, readJson, requirePermission } from "@/lib/notifications/http";
import { updateRule } from "@/lib/notifications/rules";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/admin/notifications/rules/:id — configure/enable/disable a rule.
export async function PATCH(request: Request, ctx: Ctx) {
  const user = await requirePermission("manageRules");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  if (!body) return err("Invalid rule payload.");
  const result = await updateRule(id, body);
  if ("error" in result) return err(result.error, 404);
  await audit(user, "notify.rules.update", id);
  return Response.json(result);
}
