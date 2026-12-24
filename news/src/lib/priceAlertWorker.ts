import { ObjectId } from "mongodb";
import { collections, connect } from "./db";
import { sendPriceAlertEmail } from "./email";
import { marketDetail } from "./marketData";
import { instrumentBySymbol } from "./markets";
import { sendPushBatch } from "./notifications/push";

type AlertDoc = {
  _id: ObjectId;
  userId: ObjectId;
  symbol: string;
  slug: string;
  condition?: "above" | "below" | "crosses";
  direction: "above" | "below" | "crosses";
  targetPrice?: number;
  price: number;
  repeat?: boolean;
  cooldownMinutes?: number;
  channels?: { inApp: boolean; push: boolean; email: boolean };
  status?: "active" | "triggered" | "paused";
  lastEvaluatedPrice?: number;
  triggeredAt?: Date;
};

function isMarketHours() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const day = value.weekday;
  const minutes = Number(value.hour) * 60 + Number(value.minute);
  return day !== "Sat" && day !== "Sun" && minutes >= 555 && minutes <= 930;
}

function shouldTrigger(alert: AlertDoc, current: number) {
  const target = alert.targetPrice ?? alert.price;
  const condition = alert.condition ?? alert.direction;
  if (condition === "above") return current >= target;
  if (condition === "below") return current <= target;
  const previous = alert.lastEvaluatedPrice;
  return previous != null &&
    ((previous < target && current >= target) || (previous > target && current <= target));
}

async function dispatch(alert: AlertDoc, current: number) {
  const inst = instrumentBySymbol(alert.symbol);
  const title = `Price alert: ${inst?.name ?? alert.symbol}`;
  const body = `${alert.symbol} triggered at ${current.toLocaleString("en-IN")}`;
  const href = `/markets/${alert.slug}`;
  const channels = alert.channels ?? { inApp: true, push: true, email: false };

  await Promise.allSettled([
    channels.inApp
      ? (async () => {
          const notification = await collections.notifications.insertOne({
            type: "MARKET_UPDATE",
            priority: "HIGH",
            title,
            body,
            url: href,
            tag: `alert-${alert._id}`,
            meta: { condition: alert.condition ?? alert.direction, targetPrice: alert.targetPrice ?? alert.price, triggeredPrice: current },
            createdAt: new Date(),
          } as never);
          await collections.userNotifications.insertOne({
            userId: alert.userId,
            notificationId: notification.insertedId,
            createdAt: new Date(),
          } as never);
        })()
      : Promise.resolve(),
    channels.push
      ? (async () => {
          const subscriptions = await collections.pushSubscriptions
            .find({ userId: alert.userId, status: "active" })
            .project({ _id: 1 })
            .toArray();
          await sendPushBatch(subscriptions.map((sub) => ({
            logId: `${alert._id}-${sub._id}`,
            subscriptionId: String(sub._id),
            payload: {
              n: `alert-${alert._id}`,
              t: "MARKET_UPDATE",
              title,
              body,
              url: href,
              p: "HIGH",
              ts: Date.now(),
              tag: `alert-${alert._id}`,
            },
          })));
        })()
      : Promise.resolve(),
    channels.email
      ? (async () => {
          const user = await collections.users.findOne({ _id: alert.userId });
          if (typeof user?.email === "string") {
            await sendPriceAlertEmail({
              to: user.email,
              name: typeof user.name === "string" ? user.name : undefined,
              displayName: inst?.name ?? alert.symbol,
              condition: alert.condition ?? alert.direction,
              targetPrice: alert.targetPrice ?? alert.price,
              triggeredPrice: current,
              currency: inst?.currency ?? "INR",
              href: `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://goodmorningindian.com"}${href}`,
            });
          }
        })()
      : Promise.resolve(),
  ]);
}

export async function runPriceAlertTick() {
  if (!isMarketHours()) return;
  await connect();
  const active = await collections.marketAlerts
    .find({ status: "active" })
    .toArray() as unknown as AlertDoc[];
  const bySymbol = new Map<string, AlertDoc[]>();
  active.forEach((alert) => bySymbol.set(alert.symbol, [...(bySymbol.get(alert.symbol) ?? []), alert]));

  for (const [symbol, alerts] of bySymbol) {
    const inst = instrumentBySymbol(symbol);
    if (!inst) continue;
    try {
      const detail = await marketDetail(inst.slug, "1D");
      if (!detail) continue;
      const current = detail.price;
      for (const alert of alerts) {
        if (!shouldTrigger(alert, current)) {
          await collections.marketAlerts.updateOne({ _id: alert._id, status: "active" }, {
            $set: { lastEvaluatedPrice: current, updatedAt: new Date() },
          });
          continue;
        }
        const repeat = alert.repeat === true;
        const cooldown = Math.max(1, alert.cooldownMinutes ?? 60) * 60_000;
        if (repeat && alert.triggeredAt && Date.now() - alert.triggeredAt.getTime() < cooldown) continue;
        const claimed = await collections.marketAlerts.findOneAndUpdate(
          { _id: alert._id, status: "active" },
          {
            $set: repeat
              ? { triggeredAt: new Date(), triggeredPrice: current, lastEvaluatedPrice: current, updatedAt: new Date() }
              : { status: "triggered", triggeredAt: new Date(), triggeredPrice: current, lastEvaluatedPrice: current, updatedAt: new Date() },
          },
          { returnDocument: "after" },
        );
        if (claimed) await dispatch(alert, current);
      }
    } catch (error) {
      console.error("[alerts] quote/evaluation failed", symbol, error);
    }
  }
}
