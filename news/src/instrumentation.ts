// Runs the durable job queue (article audio, pushes, automation rules)
// inside the Next process so queued work doesn't depend on an external
// cron hitting /api/cron/notifications. The tick's Mongo lock keeps
// overlapping instances — dev server, self-hosted replicas — from
// double-processing; on serverless the interval only fires while an
// instance is warm, so external cron remains the safety net there.
// Set NOTIFY_TICK_MS=0 to disable and rely on external cron alone.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const intervalMs = Number(process.env.NOTIFY_TICK_MS ?? 60_000);
  if (Number.isFinite(intervalMs) && intervalMs > 0) {
    const { runNotificationTick } = await import("@/lib/notifications/worker");
    const tick = () => {
      runNotificationTick("cron").catch(() => {});
    };
    setInterval(tick, intervalMs).unref();
    tick();
  }

  // Feed discovery has the same self-hosted fallback. The worker-side Mongo
  // lock is authoritative, while this interval and /api/cron/discovery are
  // interchangeable triggers. DISCOVERY_TICK_MS=0 disables the local trigger.
  const discoveryMs = Number(process.env.DISCOVERY_TICK_MS ?? 30 * 60_000);
  if (Number.isFinite(discoveryMs) && discoveryMs > 0) {
    const { runScheduledDiscoveryFetch } = await import("@/lib/discovery");
    const tick = () => {
      runScheduledDiscoveryFetch("interval").catch(() => {});
    };
    setInterval(tick, discoveryMs).unref();
    tick();
  }
}
