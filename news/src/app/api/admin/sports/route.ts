import { getSportsAdminStatus, saveSportsConfig, syncSportsData } from "@/lib/sports/service";
import { isResponse, readJson, requireAdmin } from "@/lib/notifications/http";
import type { SportsConfig } from "@/lib/sports/types";

export const maxDuration = 300;

export async function GET() {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  try {
    return Response.json(await getSportsAdminStatus());
  } catch (error) {
    console.error("[sports-admin] status query failed:", error);
    return Response.json({ error: "Sports status is unavailable." }, { status: 502 });
  }
}

export async function PATCH(request: Request) {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  const body = await readJson(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "A sports configuration object is required." }, { status: 400 });
  }
  const raw = body as Partial<SportsConfig>;
  if (!Array.isArray(raw.enabledSports) || !raw.providers || !Array.isArray(raw.competitions)) {
    return Response.json({ error: "Configuration must include enabledSports, providers and competitions." }, { status: 400 });
  }
  try {
    return Response.json({ config: await saveSportsConfig(raw) });
  } catch (error) {
    console.error("[sports-admin] config save failed:", error);
    return Response.json({ error: "Sports configuration could not be saved." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  const body = await readJson(request);
  if (body && typeof body === "object" && (body as { action?: unknown }).action !== "sync") {
    return Response.json({ error: "Unsupported sports admin action." }, { status: 400 });
  }
  try {
    const result = await syncSportsData(true);
    return Response.json({ ok: result.errors.length === 0, ...result }, {
      status: result.errors.length && !result.synchronized ? 502 : 200,
    });
  } catch (error) {
    console.error("[sports-admin] manual sync failed:", error);
    return Response.json({ error: error instanceof Error ? error.message : "Synchronization failed." }, { status: 500 });
  }
}
