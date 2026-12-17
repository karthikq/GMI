import { randomUUID } from "node:crypto";
import { syncSportsData } from "@/lib/sports/service";
import { sportsDataEnabled } from "@/lib/sports/feature";
import { cronAuthorizationError } from "@/lib/cronAuth";

export const maxDuration = 300;

export async function GET(request: Request) {
  const unauthorized = cronAuthorizationError(request);
  if (unauthorized) return unauthorized;
  const startedAt = Date.now();
  const executionId = randomUUID();
  if (!sportsDataEnabled()) {
    return Response.json({
      executionId,
      status: "ok",
      durationMs: Date.now() - startedAt,
      processedCount: 0,
      failureCount: 0,
      skipped: true,
      message: "Sports data is disabled.",
    });
  }
  try {
    const result = await syncSportsData(false);
    return Response.json({
      executionId,
      status: result.errors.length ? "failed" : "ok",
      durationMs: Date.now() - startedAt,
      processedCount: result.synchronized,
      failureCount: result.errors.length,
      synchronized: result.synchronized,
      skipped: result.skipped ?? false,
      ...(result.errors.length ? { message: "One or more sports data sources failed." } : {}),
    }, {
      status: result.errors.length ? 502 : 200,
    });
  } catch {
    return Response.json({
      executionId,
      status: "failed",
      durationMs: Date.now() - startedAt,
      processedCount: 0,
      failureCount: 1,
      error: "Sports data synchronization failed.",
    }, { status: 500 });
  }
}
