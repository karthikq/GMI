import { randomUUID } from "node:crypto";
import { runNotificationTick } from "@/lib/notifications/worker";
import { cronAuthorizationError } from "@/lib/cronAuth";

export async function GET(request: Request) {
  const unauthorized = cronAuthorizationError(request);
  if (unauthorized) return unauthorized;
  const startedAt = Date.now();
  const executionId = randomUUID();
  try {
    const result = await runNotificationTick("cron");
    if ("error" in result) {
      return Response.json(
        {
          executionId,
          status: "busy",
          durationMs: Date.now() - startedAt,
          processedCount: 0,
          failureCount: 0,
          message: result.error,
        },
        { status: 409 },
      );
    }
    const failureCount = result.jobsFailed + result.pushFailed + result.errors.length;
    return Response.json(
      {
        executionId: result.runId,
        status: failureCount ? "failed" : "ok",
        durationMs: Date.now() - startedAt,
        processedCount: result.jobsDone + result.jobsFailed + result.pushSent + result.pushFailed,
        failureCount,
        jobsDone: result.jobsDone,
        pushSent: result.pushSent,
        ...(failureCount ? { message: "One or more notification jobs failed." } : {}),
      },
      { status: failureCount ? 502 : 200 },
    );
  } catch {
    return Response.json(
      {
        executionId,
        status: "failed",
        durationMs: Date.now() - startedAt,
        processedCount: 0,
        failureCount: 1,
        error: "Notification scheduler execution failed.",
      },
      { status: 500 },
    );
  }
}
