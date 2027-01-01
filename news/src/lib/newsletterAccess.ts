import type { UpdateFilter } from "mongodb";
import { collections, connect, type SubscriberDoc } from "./db";
import { effectivePlan, type PlanId } from "./entitlements";
import {
  FREE_BRIEFING_EMAIL_LIMIT,
  briefingIssueDisposition,
} from "./newsletterPolicy";

export {
  FREE_BRIEFING_EMAIL_LIMIT,
  briefingIssueDisposition,
  hasNewsletterTierAccess,
} from "./newsletterPolicy";
const STALE_RESERVATION_MS = 60 * 60 * 1000;

type BriefingFreeReservation = {
  deliveryId: string;
  issueNumber: number;
  reservedAt: Date;
};

export type BriefingReservation =
  | { kind: "unlimited" }
  | { kind: "reserved"; issueNumber: number }
  | { kind: "limit"; sentCount: number }
  | { kind: "busy" }
  | { kind: "not-subscribed" };

export async function newsletterPlanForEmail(email: string): Promise<PlanId> {
  await connect();
  const user = await collections.users.findOne(
    { email: email.trim().toLowerCase() },
    { projection: { plan: 1, subscription: 1 } },
  );
  return effectivePlan(
    user
      ? {
          plan: typeof user.plan === "string" ? user.plan : undefined,
          subscription: user.subscription,
        }
      : null,
  );
}

export async function getBriefingFreeEmailCount(email: string): Promise<number> {
  await connect();
  const normalizedEmail = email.trim().toLowerCase();
  const count = await initializeBriefingFreeEmailCount(normalizedEmail);
  return count;
}

async function initializeBriefingFreeEmailCount(email: string): Promise<number> {
  let subscriber = await collections.subscribers.findOne(
    { email },
    { projection: { briefingFreeIssueCount: 1 } },
  );
  if (!subscriber) return 0;
  if (typeof subscriber.briefingFreeIssueCount === "number") {
    return Math.max(0, subscriber.briefingFreeIssueCount);
  }

  const [legacySent, queuedEngineSent] = await Promise.all([
    collections.deliveries.countDocuments({
      email,
      letter: "briefing",
      kind: "issue",
      status: "sent",
    }),
    collections.letterDeliveries.countDocuments({
      email,
      templateId: "briefing",
      status: { $in: ["SENT", "DELIVERED"] },
    }),
  ]);
  const historicalCount = legacySent + queuedEngineSent;
  await collections.subscribers.updateOne(
    { email, briefingFreeIssueCount: { $exists: false } },
    { $set: { briefingFreeIssueCount: historicalCount } },
  );
  subscriber = await collections.subscribers.findOne(
    { email },
    { projection: { briefingFreeIssueCount: 1 } },
  );
  const count = Number(subscriber?.briefingFreeIssueCount ?? historicalCount);
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

export async function reserveBriefingFreeEmail(
  emailField: string,
  deliveryId: string,
): Promise<BriefingReservation> {
  const email = emailField.trim().toLowerCase();
  if ((await newsletterPlanForEmail(email)) !== "free") return { kind: "unlimited" };

  await connect();
  let subscriber = await collections.subscribers.findOne(
    { email, letters: "briefing" },
    {
      projection: {
        briefingFreeIssueCount: 1,
        briefingFreeIssueReservation: 1,
      },
    },
  );
  if (!subscriber) return { kind: "not-subscribed" };
  await initializeBriefingFreeEmailCount(email);
  subscriber = await collections.subscribers.findOne(
    { email, letters: "briefing" },
    {
      projection: {
        briefingFreeIssueCount: 1,
        briefingFreeIssueReservation: 1,
      },
    },
  );
  if (!subscriber) return { kind: "not-subscribed" };

  const now = new Date();
  const reservation = subscriber.briefingFreeIssueReservation as
    | BriefingFreeReservation
    | undefined;
  if (
    reservation?.reservedAt &&
    now.getTime() - new Date(reservation.reservedAt).getTime() > STALE_RESERVATION_MS
  ) {
    await collections.subscribers.updateOne(
      {
        email,
        "briefingFreeIssueReservation.deliveryId": reservation.deliveryId,
        "briefingFreeIssueReservation.reservedAt": reservation.reservedAt,
      },
      {
        $inc: { briefingFreeIssueCount: 1 },
        $unset: { briefingFreeIssueReservation: "" },
      },
    );
    subscriber = await collections.subscribers.findOne(
      { email, letters: "briefing" },
      {
        projection: {
          briefingFreeIssueCount: 1,
          briefingFreeIssueReservation: 1,
        },
      },
    );
    if (!subscriber) return { kind: "not-subscribed" };
  }

  const sentCount = Math.max(0, Number(subscriber.briefingFreeIssueCount ?? 0) || 0);
  if (briefingIssueDisposition("free", sentCount) === "limit") {
    return { kind: "limit", sentCount };
  }
  const activeReservation = subscriber.briefingFreeIssueReservation as
    | BriefingFreeReservation
    | undefined;
  if (activeReservation) {
    return activeReservation.deliveryId === deliveryId
      ? { kind: "reserved", issueNumber: activeReservation.issueNumber }
      : { kind: "busy" };
  }

  const issueNumber = sentCount + 1;
  const reserved = await collections.subscribers.updateOne(
    {
      email,
      letters: "briefing",
      $and: [
        {
          $or: [
            { briefingFreeIssueCount: { $exists: false } },
            { briefingFreeIssueCount: { $lt: FREE_BRIEFING_EMAIL_LIMIT } },
          ],
        },
        { briefingFreeIssueReservation: { $exists: false } },
      ],
    },
    {
      $set: {
        briefingFreeIssueReservation: {
          deliveryId,
          issueNumber,
          reservedAt: now,
        },
      },
    },
  );
  if (reserved.modifiedCount === 1) return { kind: "reserved", issueNumber };

  subscriber = await collections.subscribers.findOne(
    { email, letters: "briefing" },
    {
      projection: {
        briefingFreeIssueCount: 1,
        briefingFreeIssueReservation: 1,
      },
    },
  );
  if (!subscriber) return { kind: "not-subscribed" };
  const latestCount = Math.max(0, Number(subscriber.briefingFreeIssueCount ?? 0) || 0);
  if (briefingIssueDisposition("free", latestCount) === "limit") {
    return { kind: "limit", sentCount: latestCount };
  }
  const latestReservation = subscriber.briefingFreeIssueReservation as
    | BriefingFreeReservation
    | undefined;
  if (latestReservation?.deliveryId === deliveryId) {
    return { kind: "reserved", issueNumber: latestReservation.issueNumber };
  }
  return { kind: "busy" };
}

export async function finishBriefingFreeEmail(
  emailField: string,
  deliveryId: string,
  outcome: "sent" | "failed",
): Promise<void> {
  const email = emailField.trim().toLowerCase();
  await connect();
  const update: UpdateFilter<SubscriberDoc> =
    outcome === "sent"
      ? {
          $inc: { briefingFreeIssueCount: 1 },
          $unset: { briefingFreeIssueReservation: "" },
        }
      : { $unset: { briefingFreeIssueReservation: "" } };
  const result = await collections.subscribers.updateOne(
    { email, "briefingFreeIssueReservation.deliveryId": deliveryId },
    update,
  );
  if (result.matchedCount === 1 || outcome === "failed") return;

  const subscriber = await collections.subscribers.findOne(
    { email },
    { projection: { briefingFreeIssueCount: 1 } },
  );
  if (Number(subscriber?.briefingFreeIssueCount ?? 0) < FREE_BRIEFING_EMAIL_LIMIT) {
    throw new Error("The free Morning Briefing send could not be recorded.");
  }
}
