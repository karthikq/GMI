import { runNotificationTick } from "@/lib/notifications/worker";

// Notification scheduler entrypoint — same trigger model as /api/cron/deliver:
//   Hostinger cron:    curl -s -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/notifications
//   cron-job.org etc.: same HTTPS GET on a * * * * * schedule
// Jobs are durable in Mongo; the trigger only controls latency. Running it
// more often is always safe — atomic claims prevent duplicate processing.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runNotificationTick("cron");
    if ("error" in result) {
      return Response.json({ ok: true, busy: result.error });
    }
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Notification tick failed." },
      { status: 500 },
    );
  }
}
