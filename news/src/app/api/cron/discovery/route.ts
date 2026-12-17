import { randomUUID } from "node:crypto";
import { runScheduledDiscoveryFetch } from "@/lib/discovery";
import { cronAuthorizationError } from "@/lib/cronAuth";

export const maxDuration = 60;

export async function GET(request: Request) {
  const unauthorized = cronAuthorizationError(request);
  if (unauthorized) return unauthorized;
  const startedAt = Date.now();
  const executionId = randomUUID();
  try {
    const result = await runScheduledDiscoveryFetch("cron");
    const failureCount = result.results.filter((item) => !item.ok).length;
    return Response.json(
      {
        executionId,
        status: failureCount ? "failed" : "ok",
        durationMs: Date.now() - startedAt,
        processedCount: result.checkedSources,
        failureCount,
        fetchedSources: result.fetchedSources,
        inserted: result.inserted,
        duplicates: result.duplicates,
      },
      { status: failureCount ? 502 : 200 },
    );
  } catch (error) {
    return Response.json(
      {
        executionId,
        status: "failed",
        durationMs: Date.now() - startedAt,
        processedCount: 0,
        failureCount: 1,
        error: "Discovery scheduler execution failed.",
      },
      { status: error instanceof Error && "status" in error && typeof error.status === "number" ? error.status : 500 },
    );
  }
}
