import { getAdsConfig, isAdsenseClientId } from "@/lib/ads";
import { collections, connect } from "@/lib/db";
import { requireAdmin, isResponse } from "@/lib/notifications/http";
import { privateJson } from "@/lib/invitationHttp";
import { cashfreePlanHealth } from "@/lib/cashfree";

export async function GET() {
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  try {
    await connect();
    const [sources, recentLogs, cashfree, ads] = await Promise.all([
      collections.newsSources
        .find({}, { projection: { name: 1, enabled: 1, lastFetchAt: 1, lastSuccessAt: 1, lastError: 1 } })
        .sort({ name: 1 })
        .toArray(),
      collections.newsFetchLogs
        .find({}, { projection: { sourceName: 1, status: 1, startedAt: 1, finishedAt: 1 } })
        .sort({ startedAt: -1 })
        .limit(10)
        .toArray(),
      cashfreePlanHealth(),
      getAdsConfig(),
    ]);
    const enabled = sources.filter((source) => source.enabled);
    const lastSyncAt =
      sources
        .map((source) => source.lastFetchAt)
        .filter(Boolean)
        .sort((left, right) => new Date(right).getTime() - new Date(left).getTime())[0] ?? null;
    const slotCount = Object.values(ads.placements).filter((placement) => Boolean(placement.slotId)).length;
    const adsEnabled = ads.enabled && process.env.NEXT_PUBLIC_ADSENSE_ENABLED === "true";

    return privateJson({
      checkedAt: new Date().toISOString(),
      rss: {
        enabledFeeds: enabled.length,
        healthyFeeds: enabled.filter((source) => source.lastSuccessAt && !source.lastError).length,
        failingFeeds: enabled.filter((source) => Boolean(source.lastError)).length,
        neverFetched: enabled.filter((source) => !source.lastFetchAt).length,
        lastSyncAt,
        feeds: sources.map((source) => ({
          id: String(source._id),
          name: String(source.name ?? "RSS feed"),
          enabled: Boolean(source.enabled),
          status: !source.enabled
            ? "disabled"
            : source.lastError
              ? "failing"
              : source.lastSuccessAt
                ? "healthy"
                : "pending",
          lastSyncedAt: source.lastFetchAt ?? null,
        })),
        recent: recentLogs.map((log) => ({
          source: String(log.sourceName ?? "RSS feed"),
          status: log.status === "success" ? "healthy" : "failed",
          startedAt: log.startedAt ?? null,
          finishedAt: log.finishedAt ?? null,
        })),
      },
      cashfree,
      adsense: {
        configured: isAdsenseClientId(ads.clientId),
        enabled: adsEnabled,
        testMode: ads.testMode,
        placementsConfigured: slotCount,
        updatedAt: ads.updatedAt,
      },
    });
  } catch {
    return privateJson({ error: "Couldn't load platform health." }, { status: 503 });
  }
}
