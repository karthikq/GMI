import { audit, err, isResponse, requirePermission } from "@/lib/notifications/http";
import { getRules, upsertDefaultRules } from "@/lib/notifications/rules";

// GET /api/admin/notifications/rules — all automation rules (seeds created
// lazily, all disabled until configured).
export async function GET() {
  const user = await requirePermission("manageRules");
  if (isResponse(user)) return user;
  try {
    return Response.json({ rules: await getRules() });
  } catch {
    return err("Could not load automation rules.", 500);
  }
}

// POST /api/admin/notifications/rules — restore the default rule seeds.
export async function POST() {
  const user = await requirePermission("manageRules");
  if (isResponse(user)) return user;
  await upsertDefaultRules();
  await audit(user, "notify.rules.reseed", "notificationRules");
  return Response.json({ ok: true });
}
