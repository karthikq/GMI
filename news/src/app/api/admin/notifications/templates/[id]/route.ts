import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { audit, err, isResponse, readJson, requirePermission, str } from "@/lib/notifications/http";
import { NOTIFICATION_TYPES } from "@/lib/notifications/types";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/admin/notifications/templates/:id
export async function PATCH(request: Request, ctx: Ctx) {
  const user = await requirePermission("manageSettings");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return err("Unknown template.", 404);
  const body = (await readJson(request)) as Record<string, unknown> | null;
  if (!body) return err("Invalid template payload.");
  const $set: Record<string, unknown> = { updatedAt: new Date() };
  const name = str(body.name, 120); if (name) $set.name = name;
  const title = str(body.title, 120); if (title) $set.title = title;
  const bodyText = str(body.body, 500); if (bodyText) $set.body = bodyText;
  const type = str(body.type, 40);
  if (type && NOTIFICATION_TYPES.includes(type as never)) $set.type = type;
  const image = str(body.image, 2048); if (image) $set.image = image;
  const url = str(body.url, 2048); if (url) $set.url = url;
  await connect();
  const result = await collections.notificationTemplates.updateOne({ _id: new ObjectId(id) }, { $set });
  if (!result.matchedCount) return err("Unknown template.", 404);
  await audit(user, "notify.template.update", id);
  return Response.json({ ok: true });
}

// DELETE /api/admin/notifications/templates/:id
export async function DELETE(_request: Request, ctx: Ctx) {
  const user = await requirePermission("manageSettings");
  if (isResponse(user)) return user;
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) return err("Unknown template.", 404);
  await connect();
  const result = await collections.notificationTemplates.deleteOne({ _id: new ObjectId(id) });
  if (!result.deletedCount) return err("Unknown template.", 404);
  await audit(user, "notify.template.delete", id);
  return Response.json({ ok: true });
}
