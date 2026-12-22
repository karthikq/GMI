import { revalidatePath } from "next/cache";
import { audit, isResponse, readJson, requireAdmin } from "@/lib/notifications/http";
import {
  getAdsConfig,
  saveAdsConfig,
  validateAdsConfigInput,
} from "@/lib/ads";
import { recordAdminAction } from "@/lib/adminAudit";

export async function GET() {
  const user = await requireAdmin();
  if (isResponse(user)) return user;
  return Response.json({ config: await getAdsConfig() }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function PUT(request: Request) {
  const user = await requireAdmin();
  if (isResponse(user)) return user;
  const parsed = validateAdsConfigInput(await readJson(request));
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });

  const previous = await getAdsConfig();
  const config = await saveAdsConfig(parsed.config);
  await audit(user, "ads.settings.update", "advertisements");
  await recordAdminAction({
    actor: { id: user.id, name: user.name, role: user.role },
    action: previous.enabled === config.enabled ? "ads.settings.update" : "ads.toggle",
    targetType: "adsense",
    details: { enabled: config.enabled, testMode: config.testMode },
  });
  revalidatePath("/", "layout");
  revalidatePath("/admin/ads");
  return Response.json({ config });
}
