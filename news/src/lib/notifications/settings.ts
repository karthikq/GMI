// Centre-wide notification settings, stored in the existing settings
// collection (_id "notify") so admins can tune retention and caps without a
// deploy.
import { collections, connect } from "../db";

export type NotifySettings = {
  retentionDays: number; // inbox + delivery-log retention
  pushDailyLimit: number; // default per-reader daily push cap
};

const DEFAULTS: NotifySettings = { retentionDays: 90, pushDailyLimit: 3 };

export async function getNotifySettings(): Promise<NotifySettings> {
  await connect();
  const doc = await collections.settings.findOne({ _id: "notify" });
  try {
    const parsed = JSON.parse(doc?.value ?? "") as Partial<NotifySettings>;
    return {
      retentionDays: Math.min(Math.max(Number(parsed.retentionDays) || DEFAULTS.retentionDays, 7), 730),
      pushDailyLimit: Math.min(Math.max(Number(parsed.pushDailyLimit) || DEFAULTS.pushDailyLimit, 0), 50),
    };
  } catch {
    return DEFAULTS;
  }
}

export async function saveNotifySettings(input: Partial<NotifySettings>): Promise<NotifySettings> {
  await connect();
  const next = {
    retentionDays: Math.min(Math.max(Math.trunc(Number(input.retentionDays)) || DEFAULTS.retentionDays, 7), 730),
    pushDailyLimit: Math.min(Math.max(Math.trunc(Number(input.pushDailyLimit)) || DEFAULTS.pushDailyLimit, 0), 50),
  };
  await collections.settings.updateOne(
    { _id: "notify" },
    { $set: { value: JSON.stringify(next) } },
    { upsert: true },
  );
  return next;
}

// Retention cleanup — runs inside the tick. Deletes ancient inbox rows,
// resolved delivery logs and expired notification docs.
export async function applyRetention(now: Date): Promise<number> {
  const { retentionDays } = await getNotifySettings();
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);
  const [inbox, logs, notifications] = await Promise.all([
    collections.userNotifications.deleteMany({ createdAt: { $lt: cutoff } }),
    collections.notificationDeliveryLogs.deleteMany({
      createdAt: { $lt: cutoff },
      status: { $in: ["ACCEPTED", "DEVICE_RECEIVED", "FAILED", "EXPIRED", "SKIPPED", "CANCELLED"] },
    }),
    collections.notifications.deleteMany({
      createdAt: { $lt: cutoff },
      expiresAt: { $lt: now },
    }),
  ]);
  return inbox.deletedCount + logs.deletedCount + notifications.deletedCount;
}
