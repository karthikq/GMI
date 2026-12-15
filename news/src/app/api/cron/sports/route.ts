import { syncSportsData } from "@/lib/sports/service";
import { sportsDataEnabled } from "@/lib/sports/feature";

export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!sportsDataEnabled()) {
    return Response.json({ ok: true, skipped: true, reason: "Sports data is disabled." });
  }
  try {
    const result = await syncSportsData(false);
    return Response.json({ ok: result.errors.length === 0, ...result }, {
      status: result.errors.length && !result.synchronized ? 502 : 200,
    });
  } catch (error) {
    console.error("[sports-cron] synchronization failed:", error);
    return Response.json({ error: "Sports synchronization failed." }, { status: 500 });
  }
}
