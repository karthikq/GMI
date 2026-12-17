import { randomUUID } from "node:crypto";
import { runSchedulerTick } from "@/lib/deliveryEngine";
import { cronAuthorizationError } from "@/lib/cronAuth";

export async function GET(request: Request) {
  const unauthorized = cronAuthorizationError(request);
  if (unauthorized) return unauthorized;
  const startedAt = Date.now();
  const executionId = randomUUID();
  try {
    const result = await runSchedulerTick("cron");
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
    const failed = result.errors.length > 0 || result.failed > 0;
    return Response.json(
      {
        executionId: result.runId,
        status: failed ? "failed" : "ok",
        durationMs: result.durationMs,
        processedCount: result.claimed,
        failureCount: result.failed + result.errors.length,
        plannedEditions: result.plannedEditions,
        queued: result.queued,
        sent: result.sent,
        skipped: result.skipped,
        missedMarked: result.missedMarked,
        ...(failed ? { message: "One or more scheduler operations failed." } : {}),
      },
      { status: failed ? 502 : 200 },
    );
  } catch {
    return Response.json(
      {
        executionId,
        status: "failed",
        durationMs: Date.now() - startedAt,
        processedCount: 0,
        failureCount: 1,
        error: "Newsletter scheduler execution failed.",
      },
      { status: 500 },
    );
  }
}
