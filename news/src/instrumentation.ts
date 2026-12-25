// External cron is the canonical trigger. Local intervals are opt-in only,
// so a second scheduler is not silently started in a long-lived Next process.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const intervalMs = Number(process.env.NOTIFY_TICK_MS ?? 0);
  if (Number.isFinite(intervalMs) && intervalMs > 0) {
    const { runNotificationTick } = await import("@/lib/notifications/worker");
    const tick = () => {
      runNotificationTick("cron").catch(() => {});
    };
    setInterval(tick, intervalMs).unref();
    
    tick();
  }

  const discoveryMs = Number(process.env.DISCOVERY_TICK_MS ?? 0);
  if (Number.isFinite(discoveryMs) && discoveryMs > 0) {
    const { runScheduledDiscoveryFetch } = await import("@/lib/discovery");
    const tick = () => {
      runScheduledDiscoveryFetch("interval").catch(() => {});
    };
    setInterval(tick, discoveryMs).unref();
    tick();
  }

  if (process.env.ENABLE_ALERT_WORKER !== "false") {
    const intervalMs = Number(process.env.ALERT_POLL_INTERVAL_MS ?? 60_000);
    const { runPriceAlertTick } = await import("@/lib/priceAlertWorker");
    const tick = () => runPriceAlertTick().catch(() => {});
    setInterval(tick, intervalMs).unref();
    tick();
  }
}
