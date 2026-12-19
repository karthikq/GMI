// Server-side send gates shared by the campaign action routes: who may send
// what, and whether a campaign needs approval before it can go out.
import { collections, connect } from "../db";
import { canNotify, canTargetAudience, audienceIsGlobal } from "./permissions";
import type { NotificationCampaignDoc } from "./types";
import type { SessionUser } from "../auth";
import { ObjectId } from "mongodb";

export async function campaignById(id: string): Promise<NotificationCampaignDoc | null> {
  await connect();
  if (!ObjectId.isValid(id)) return null;
  return collections.notificationCampaigns.findOne({ _id: new ObjectId(id) });
}

// The permission needed to SEND this campaign: breaking for urgent/breaking,
// global for site-wide audiences, desk for scoped ones.
export function sendPermissionFor(campaign: NotificationCampaignDoc) {
  if (campaign.type === "BREAKING_NEWS" || campaign.priority === "URGENT") return "sendBreaking" as const;
  return audienceIsGlobal(campaign.audience) ? ("sendGlobal" as const) : ("sendDesk" as const);
}

export function canSendCampaign(user: SessionUser, campaign: NotificationCampaignDoc): true | string {
  const permission = sendPermissionFor(campaign);
  if (!canNotify(user.role, permission)) {
    return permission === "sendBreaking"
      ? "Breaking news sends are restricted to admins and editors."
      : permission === "sendGlobal"
        ? "Global sends are restricted to admins and editors."
        : "You don't have permission to send campaigns.";
  }
  if (!canTargetAudience(user.role, campaign.audience)) {
    return "Your role cannot target this audience.";
  }
  return true;
}

// Approval state required before queueing: campaigns submitted for review
// must be approved by someone with the approve permission.
export async function approveCampaign(id: string, user: SessionUser) {
  await connect();
  const now = new Date();
  const doc = await collections.notificationCampaigns.findOneAndUpdate(
    { _id: new ObjectId(id), status: "PENDING_APPROVAL" },
    {
      $set: {
        status: "DRAFT",
        approvedBy: {
          id: user.id,
          ...(user.email ? { email: user.email } : {}),
          at: now,
        },
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  return doc;
}
