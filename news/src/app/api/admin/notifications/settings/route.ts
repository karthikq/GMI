import { audit, err, isResponse, readJson, requirePermission } from "@/lib/notifications/http";
import { getNotifySettings, saveNotifySettings } from "@/lib/notifications/settings";

// GET /api/admin/notifications/settings
export async function GET() {
  const user = await requirePermission("view");
  if (isResponse(user)) return user;
  return Response.json({ settings: await getNotifySettings() });
}

// PUT /api/admin/notifications/settings
export async function PUT(request: Request) {
  const user = await requirePermission("manageSettings");
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as Record<string, unknown> | null;
  if (!body) return err("Invalid settings payload.");
  const settings = await saveNotifySettings({
    retentionDays: Number(body.retentionDays),
    pushDailyLimit: Number(body.pushDailyLimit),
  });
  await audit(user, "notify.settings.update", "settings", JSON.stringify(settings));
  return Response.json({ settings });
}
