import { collections, connect } from "@/lib/db";
import { audit, isResponse, readJson, requireSportsEditor } from "@/lib/notifications/http";
import { updateManualMatch, type ManualMatchState } from "@/lib/sports/manual";
import type { SportsMatch } from "@/lib/sports/types";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireSportsEditor();
  if (isResponse(user)) return user;
  const { id } = await params;
  if (!id.startsWith("manual:") || id.length > 100) {
    return Response.json({ error: "Invalid manual match ID." }, { status: 400 });
  }
  const input = await readJson(request);
  await connect();
  const current = await collections.sportsMatches.findOne({ _id: id, provider: "manual" });
  if (!current) return Response.json({ error: "Manual match not found." }, { status: 404 });
  if (!current.manualData || typeof current.manualData !== "object") {
    return Response.json({ error: "Manual match state is invalid." }, { status: 409 });
  }
  const updated = updateManualMatch(
    current.match as SportsMatch,
    current.manualData as unknown as ManualMatchState,
    input,
    user.id,
  );
  if ("error" in updated) return Response.json({ error: updated.error }, { status: 400 });
  const now = new Date();
  const result = await collections.sportsMatches.updateOne(
    { _id: id, provider: "manual", updatedAt: current.updatedAt },
    {
      $set: {
        match: updated.match,
        state: updated.match.state,
        scheduledAt: new Date(updated.match.scheduledAt),
        manualData: updated.manualData as unknown as Record<string, unknown>,
        updatedAt: now,
      },
    },
  );
  if (!result.modifiedCount) {
    return Response.json({ error: "Another editor updated this match. Reload and retry." }, { status: 409 });
  }
  await audit(user, `sports.manual.${String((input as { action?: unknown } | null)?.action ?? "update")}`, id);
  return Response.json({ match: updated.match, manualData: updated.manualData, updatedAt: now.toISOString() });
}
