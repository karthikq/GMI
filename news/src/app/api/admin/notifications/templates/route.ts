import { collections, connect } from "@/lib/db";
import { audit, err, isResponse, readJson, requirePermission, str } from "@/lib/notifications/http";
import { NOTIFICATION_TYPES, type NotificationTemplateDoc } from "@/lib/notifications/types";

// GET /api/admin/notifications/templates
export async function GET() {
  const user = await requirePermission("create");
  if (isResponse(user)) return user;
  await connect();
  const templates = await collections.notificationTemplates
    .find({})
    .sort({ name: 1 })
    .toArray();
  return Response.json({
    templates: templates.map((t) => ({ ...t, _id: String(t._id) })),
  });
}

// POST /api/admin/notifications/templates
export async function POST(request: Request) {
  const user = await requirePermission("manageSettings");
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const name = str(body?.name, 120);
  const type = str(body?.type, 40);
  const title = str(body?.title, 120);
  const bodyText = str(body?.body, 500);
  if (!name || !type || !title || !bodyText) return err("name, type, title and body are required.");
  if (!NOTIFICATION_TYPES.includes(type as never)) return err("Unknown notification type.");
  await connect();
  const now = new Date();
  const doc: Omit<NotificationTemplateDoc, "_id"> = {
    name,
    type: type as NotificationTemplateDoc["type"],
    title,
    body: bodyText,
    ...(str(body?.image, 2048) ? { image: str(body?.image, 2048) } : {}),
    ...(str(body?.url, 2048) ? { url: str(body?.url, 2048) } : {}),
    createdAt: now,
    updatedAt: now,
  };
  const result = await collections.notificationTemplates.insertOne(doc as NotificationTemplateDoc);
  await audit(user, "notify.template.create", String(result.insertedId), name);
  return Response.json({ ok: true, id: String(result.insertedId) }, { status: 201 });
}
