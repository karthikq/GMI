import { runScheduledDiscoveryFetch } from "@/lib/discovery";

// Discovery scheduler entrypoint — same protected trigger model as the other
// /api/cron jobs. The Express worker keeps a Mongo lock and per-source due
// windows, so a frequent trigger cannot overlap or duplicate work.
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ error: "Cron endpoint is not configured." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runScheduledDiscoveryFetch("cron");
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Discovery fetch failed." },
      { status: 500 },
    );
  }
}
