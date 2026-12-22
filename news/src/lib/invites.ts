import { randomBytes } from "node:crypto";
import { ObjectId, type ClientSession } from "mongodb";
import { notifyEditorialUsers } from "./reviewNotify";
import {
  client,
  collections,
  connect,
  type NewsroomInvitationDoc,
  type NewsroomInvitationStatus,
} from "./db";
import {
  sendNewsroomInvitationEmail,
  sendNewsroomWelcomeEmail,
  type BrevoResult,
} from "./email";
import { INVITABLE_ROLES, normalizeRole, type Role } from "./roles";
import { DEFAULT_BEAT_CONFIG, DEFAULT_BEAT_DATA } from "./authorBeats";
import {
  hashInvitationToken,
  isKnownRole,
  invitationDisplayState,
  roleAfterInvitation,
} from "./invitationPolicy";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type InvitationState =
  | "pending"
  | "accepted"
  | "declined"
  | "expired"
  | "revoked"
  | "invalid"
  | "inviter-unavailable";

export class InvitationError extends Error {
  constructor(
    readonly code:
      | "invalid"
      | "expired"
      | "accepted"
      | "declined"
      | "revoked"
      | "not-pending"
      | "email-mismatch"
      | "inviter-unavailable"
      | "policy-required"
      | "role-invalid"
      | "duplicate"
      | "busy",
    message: string,
  ) {
    super(message);
    this.name = "InvitationError";
  }
}

export type InvitationActor = {
  id: string;
  email?: string;
  name: string;
};

export type InvitationView = {
  id: string;
  email: string;
  role: "admin" | "editor" | "journalist";
  status: InvitationState;
  invitedByName: string;
  invitedByEmail: string;
  createdAt: Date;
  expiresAt: Date;
  personalMessage?: string;
  acceptedAt?: Date;
};

const newToken = () => randomBytes(32).toString("hex");
const normalizedEmail = (email: string) => email.trim().toLowerCase();
const validEmail = (email: string) => /^\S+@\S+\.\S+$/.test(email) && email.length <= 254;
const isAllowedRole = (role: string): role is "admin" | "editor" | "journalist" =>
  INVITABLE_ROLES.includes(role as Role);

function stateFor(invitation: NewsroomInvitationDoc, now = new Date()): InvitationState {
  return invitationDisplayState(invitation.status, invitation.expiresAt, now) as InvitationState;
}

async function writeAudit(
  action: string,
  target: string,
  detail: Record<string, unknown>,
  actor?: { id?: string; email?: string },
  session?: ClientSession,
) {
  await collections.auditLog.insertOne(
    {
      userId: actor?.id,
      userEmail: actor?.email,
      action,
      target,
      detail: JSON.stringify(detail),
      at: new Date(),
    },
    session ? { session } : undefined,
  );
}

async function logDelivery(
  invitationId: ObjectId,
  result: BrevoResult,
  actor?: InvitationActor,
) {
  const status = result.outcome === "sent" ? "sent" : "failed";
  await collections.invites.updateOne(
    { _id: invitationId },
    { $set: { emailDeliveryStatus: status } },
  );
  await writeAudit(
    "newsroom.invitation.email-attempt",
    `invitation:${invitationId}`,
    {
      outcome: result.outcome,
      providerStatus: result.providerStatus,
      providerCode: result.providerCode,
    },
    actor,
  );
  return status;
}

export async function getInvitation(token: string): Promise<InvitationView | null> {
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  await connect();
  const invitation = await collections.invites.findOne({ tokenHash: hashInvitationToken(token) });
  if (!invitation) return null;
  const inviter = await collections.users.findOne(
    { _id: invitation.invitedBy },
    { projection: { name: 1, email: 1, role: 1 } },
  );
  const status = stateFor(invitation);
  if (
    status === "pending" &&
    (!inviter || normalizeRole(inviter.role) !== "admin")
  ) {
    return {
      id: String(invitation._id),
      email: invitation.email,
      role: invitation.role,
      status: "inviter-unavailable",
      invitedByName: inviter?.name || "Newsroom administrator",
      invitedByEmail: inviter?.email || "",
      createdAt: invitation.createdAt,
      expiresAt: invitation.expiresAt,
      personalMessage: invitation.personalMessage,
    };
  }
  return {
    id: String(invitation._id),
    email: invitation.email,
    role: invitation.role,
    status,
    invitedByName: inviter?.name || "Newsroom administrator",
    invitedByEmail: inviter?.email || "",
    createdAt: invitation.createdAt,
    expiresAt: invitation.expiresAt,
    personalMessage: invitation.personalMessage,
    acceptedAt: invitation.acceptedAt,
  };
}

export async function createInvitation(input: {
  email: string;
  role: string;
  personalMessage?: string;
  actor: InvitationActor;
}): Promise<{ id: string; delivery: "sent" | "failed" }> {
  const email = normalizedEmail(input.email);
  if (!validEmail(email)) throw new InvitationError("invalid", "Enter a valid email address.");
  if (!isAllowedRole(input.role)) {
    throw new InvitationError("role-invalid", "Choose a valid newsroom role.");
  }
  const personalMessage = String(input.personalMessage ?? "").trim().slice(0, 1000);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
  const token = newToken();

  await connect();
  const inviter = await collections.users.findOne(
    { _id: new ObjectId(input.actor.id) },
    { projection: { role: 1, plan: 1 } },
  );
  if (!inviter || normalizeRole(inviter.role, inviter.plan) !== "admin") {
    throw new InvitationError(
      "inviter-unavailable",
      "Only current administrators can invite newsroom users.",
    );
  }
  await collections.invites.updateMany(
    { email, role: input.role, status: "pending", expiresAt: { $lte: now } },
    { $set: { status: "expired" } },
  );

  const invitation: NewsroomInvitationDoc = {
    email,
    role: input.role,
    tokenHash: hashInvitationToken(token),
    invitedBy: new ObjectId(input.actor.id),
    status: "pending",
    emailDeliveryStatus: "sending",
    createdAt: now,
    expiresAt,
    lastSentAt: now,
    resendCount: 0,
    ...(personalMessage ? { personalMessage } : {}),
  };
  let insertedId: ObjectId;
  try {
    const result = await collections.invites.insertOne(invitation);
    insertedId = result.insertedId;
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      throw new InvitationError(
        "duplicate",
        "A pending invitation already exists for this email and role.",
      );
    }
    throw error;
  }

  await writeAudit(
    "newsroom.invitation.created",
    `invitation:${insertedId}`,
    { email, role: input.role, expiresAt: expiresAt.toISOString() },
    input.actor,
  );
  const result = await sendNewsroomInvitationEmail({
    to: email,
    name: email.split("@")[0],
    role: input.role,
    inviterName: input.actor.name,
    personalMessage,
    expiresAt,
    token,
  });
  return { id: String(insertedId), delivery: await logDelivery(insertedId, result, input.actor) };
}

export async function resendInvitation(
  id: string,
  actor: InvitationActor,
): Promise<{ delivery: "sent" | "failed" }> {
  if (!ObjectId.isValid(id)) throw new InvitationError("invalid", "Invitation not found.");
  await connect();
  const token = newToken();
  const now = new Date();
  const invitation = await collections.invites.findOneAndUpdate(
    {
      _id: new ObjectId(id),
      status: { $in: ["pending", "expired"] },
      emailDeliveryStatus: { $ne: "sending" },
    },
    {
      $set: {
        tokenHash: hashInvitationToken(token),
        status: "pending",
        emailDeliveryStatus: "sending",
        lastSentAt: now,
        expiresAt: new Date(now.getTime() + INVITATION_TTL_MS),
      },
      $inc: { resendCount: 1 },
    },
    { returnDocument: "after" },
  );
  if (!invitation) {
    const exists = await collections.invites.findOne({ _id: new ObjectId(id) });
    if (!exists) throw new InvitationError("invalid", "Invitation not found.");
    if (exists.emailDeliveryStatus === "sending") {
      throw new InvitationError("busy", "An email send is already in progress.");
    }
    throw new InvitationError("not-pending", "Only pending or expired invitations can be resent.");
  }

  await writeAudit(
    "newsroom.invitation.resent",
    `invitation:${id}`,
    { email: invitation.email, role: invitation.role, resendCount: invitation.resendCount },
    actor,
  );
  const result = await sendNewsroomInvitationEmail({
    to: invitation.email,
    name: invitation.email.split("@")[0],
    role: invitation.role,
    inviterName:
      (await collections.users.findOne(
        { _id: invitation.invitedBy },
        { projection: { name: 1, email: 1 } },
      ))?.name || "Good Morning Indian newsroom",
    personalMessage: invitation.personalMessage,
    expiresAt: invitation.expiresAt,
    token,
  });
  return {
    delivery: await logDelivery(invitation._id, result, actor),
  };
}

export async function revokeInvitation(id: string, actor: InvitationActor): Promise<void> {
  if (!ObjectId.isValid(id)) throw new InvitationError("invalid", "Invitation not found.");
  await connect();
  const result = await collections.invites.findOneAndUpdate(
    { _id: new ObjectId(id), status: { $in: ["pending", "expired"] } },
    { $set: { status: "revoked", revokedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!result) throw new InvitationError("not-pending", "Only active invitations can be revoked.");
  await writeAudit(
    "newsroom.invitation.revoked",
    `invitation:${id}`,
    { email: result.email, role: result.role },
    actor,
  );
}

function invitationStateError(invitation: NewsroomInvitationDoc, now: Date): InvitationError {
  const state = stateFor(invitation, now);
  if (state === "expired") return new InvitationError("expired", "This invitation has expired.");
  if (state === "accepted") return new InvitationError("accepted", "This invitation has already been accepted.");
  if (state === "declined") return new InvitationError("declined", "This invitation was declined.");
  if (state === "revoked") return new InvitationError("revoked", "This invitation was revoked.");
  return new InvitationError("not-pending", "This invitation is no longer active.");
}

export async function acceptInvitation(input: {
  token: string;
  userId: string;
  userEmail: string;
  policyAccepted: boolean;
}): Promise<{
  role: Role;
  roleChanged: boolean;
  welcomeEmail: "sent" | "failed";
  inviterNotified: boolean;
}> {
  if (!input.policyAccepted) {
    throw new InvitationError("policy-required", "Accept the editorial policy before continuing.");
  }
  if (!/^[a-f0-9]{64}$/i.test(input.token)) {
    throw new InvitationError("invalid", "This invitation link is invalid.");
  }
  if (!ObjectId.isValid(input.userId)) {
    throw new InvitationError("email-mismatch", "Sign in with the invited email address.");
  }

  await connect();
  const tokenHash = hashInvitationToken(input.token);
  const session = client.startSession();
  type AcceptedInvitation = {
    role: "admin" | "editor" | "journalist";
    roleChanged: boolean;
    invitationId: ObjectId;
    userId: ObjectId;
    email: string;
    inviterId: ObjectId;
    name: string;
    invitedRole: Role;
  };
  let accepted: AcceptedInvitation | undefined;
  try {
    accepted = await session.withTransaction(
      async () => {
      const now = new Date();
      const invitation = await collections.invites.findOne(
        { tokenHash },
        { session },
      );
      if (!invitation) throw new InvitationError("invalid", "This invitation link is invalid.");
      if (invitation.status !== "pending" || invitation.expiresAt <= now) {
        throw invitationStateError(invitation, now);
      }
      if (!isAllowedRole(invitation.role)) {
        throw new InvitationError("role-invalid", "This invitation has an unsupported role.");
      }
      const inviter = await collections.users.findOne(
        { _id: invitation.invitedBy },
        { session, projection: { name: 1, email: 1, role: 1, plan: 1 } },
      );
      if (!inviter || normalizeRole(inviter.role, inviter.plan) !== "admin") {
        throw new InvitationError(
          "inviter-unavailable",
          "The administrator who sent this invitation is no longer authorized.",
        );
      }
      const userId = new ObjectId(input.userId);
      const recipient = await collections.users.findOne({ _id: userId }, { session });
      if (
        !recipient ||
        normalizedEmail(String(recipient.email ?? "")) !== normalizedEmail(input.userEmail) ||
        normalizedEmail(String(recipient.email ?? "")) !== invitation.email
      ) {
        throw new InvitationError("email-mismatch", "Sign in with the invited email address.");
      }
      if (typeof recipient.role === "string" && !isKnownRole(recipient.role)) {
        throw new InvitationError(
          "role-invalid",
          "Your account has a role that cannot be safely changed by an invitation. Contact an administrator.",
        );
      }
      const oldRole = normalizeRole(recipient.role, recipient.plan);
      const invitedRole = invitation.role;
      const roleUpdate = roleAfterInvitation(oldRole, invitedRole);
      const role = roleUpdate.role;
      const roleChanged = roleUpdate.changed;
      const claimed = await collections.invites.updateOne(
        {
          _id: invitation._id,
          tokenHash,
          status: "pending",
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: "accepted",
            acceptedAt: now,
            acceptedBy: userId,
          },
        },
        { session },
      );
      if (claimed.modifiedCount !== 1) {
        throw new InvitationError("not-pending", "This invitation has already been used.");
      }
      await collections.users.updateOne(
        { _id: userId },
        {
          $set: {
            ...(roleChanged ? { role } : {}),
            beat: recipient.beat ?? "general",
            secondaryBeats: Array.isArray(recipient.secondaryBeats) ? recipient.secondaryBeats : [],
            beatConfig: recipient.beatConfig ?? DEFAULT_BEAT_CONFIG,
            beatData: recipient.beatData ?? DEFAULT_BEAT_DATA,
            ...(!recipient.emailVerifiedAt ? { emailVerifiedAt: now } : {}),
          },
        },
        { session },
      );
      const target = `invitation:${invitation._id}`;
      await writeAudit(
        "newsroom.invitation.accepted",
        target,
        { email: invitation.email, invitedRole, existingRole: oldRole, resultingRole: role },
        { id: String(userId), email: invitation.email },
        session,
      );
      if (roleChanged) {
        await writeAudit(
          "newsroom.role.changed",
          `user:${userId}`,
          { email: invitation.email, previousRole: oldRole, role },
          { id: String(userId), email: invitation.email },
          session,
        );
      }
      return {
        role,
        roleChanged,
        invitationId: invitation._id,
        userId,
        email: invitation.email,
        inviterId: invitation.invitedBy,
        name: String(recipient.name || recipient.username || invitation.email),
        invitedRole,
      };
      },
      {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
      },
    );
  } finally {
    await session.endSession().catch((error: unknown) => {
      console.error("[invitation] session cleanup failed", error);
    });
  }
  if (!accepted) throw new Error("Invitation acceptance transaction did not complete.");

  let welcomeEmail: "sent" | "failed" = "failed";
  try {
    const sent = await sendNewsroomWelcomeEmail({
      to: accepted.email,
      name: accepted.name,
      role: accepted.role,
    });
    welcomeEmail = sent.outcome === "sent" ? "sent" : "failed";
    await writeAudit(
      "newsroom.welcome-email.attempt",
      `invitation:${accepted.invitationId}`,
      { outcome: sent.outcome, providerStatus: sent.providerStatus },
      { id: String(accepted.userId), email: accepted.email },
    );
  } catch (error) {
    console.error("[invitation] welcome email or audit failed", error);
  }

  let inviterNotified = false;
  try {
    await notifyEditorialUsers(
      {
        key: `newsroom-invitation-accepted:${accepted.invitationId}`,
        title: "Newsroom invitation accepted",
        body: `${accepted.email} accepted the ${accepted.invitedRole} invitation.`,
        url: "/admin/invitations",
      },
      [accepted.inviterId],
    );
    inviterNotified = true;
  } catch (error) {
    console.error("[invitation] inviter notification failed", error);
  }
  return {
    role: accepted.role,
    roleChanged: accepted.roleChanged,
    welcomeEmail,
    inviterNotified,
  };
}

export async function declineInvitation(token: string): Promise<{ inviterNotified: boolean }> {
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    throw new InvitationError("invalid", "This invitation link is invalid.");
  }
  await connect();
  const now = new Date();
  const tokenHash = hashInvitationToken(token);
  const invitation = await collections.invites.findOneAndUpdate(
    { tokenHash, status: "pending", expiresAt: { $gt: now } },
    { $set: { status: "declined", declinedAt: now } },
    { returnDocument: "after" },
  );
  if (!invitation) {
    const current = await collections.invites.findOne({ tokenHash });
    if (!current) throw new InvitationError("invalid", "This invitation link is invalid.");
    throw invitationStateError(current, now);
  }

  await writeAudit(
    "newsroom.invitation.declined",
    `invitation:${invitation._id}`,
    { email: invitation.email, role: invitation.role },
    { email: invitation.email },
  );
  try {
    await notifyEditorialUsers(
      {
        key: `newsroom-invitation-declined:${invitation._id}`,
        title: "Newsroom invitation declined",
        body: `${invitation.email} declined the ${invitation.role} invitation.`,
        url: "/admin/invitations",
      },
      [invitation.invitedBy],
    );
    return { inviterNotified: true };
  } catch (error) {
    console.error("[invitation] inviter notification failed", error);
    return { inviterNotified: false };
  }
}

export async function expireInvitations(): Promise<void> {
  await connect();
  const staleSendCutoff = new Date(Date.now() - 5 * 60_000);
  await collections.invites.updateMany(
    { status: "pending", expiresAt: { $lte: new Date() } },
    { $set: { status: "expired" } },
  );
  await collections.invites.updateMany(
    { emailDeliveryStatus: "sending", lastSentAt: { $lte: staleSendCutoff } },
    { $set: { emailDeliveryStatus: "failed" } },
  );
}

export async function invitationRateLimitHit(
  bucket: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  await connect();
  const now = new Date();
  const cutoff = new Date(now.getTime() - windowMs);
  const doc = await collections.invitationRateLimits.findOneAndUpdate(
    { bucket },
    [
      {
        $set: {
          windowStart: {
            $cond: [
              { $or: [{ $eq: [{ $type: "$windowStart" }, "missing"] }, { $lte: ["$windowStart", cutoff] }] },
              now,
              "$windowStart",
            ],
          },
          count: {
            $cond: [
              { $or: [{ $eq: [{ $type: "$windowStart" }, "missing"] }, { $lte: ["$windowStart", cutoff] }] },
              1,
              { $add: ["$count", 1] },
            ],
          },
          expiresAt: new Date(now.getTime() + windowMs),
        },
      },
    ],
    { upsert: true, returnDocument: "after" },
  );
  if (!doc) throw new Error("Invitation rate-limit state could not be updated.");
  if (doc.count <= limit) return { allowed: true };
  return {
    allowed: false,
    retryAfterSec: Math.max(
      1,
      Math.ceil((doc.windowStart.getTime() + windowMs - now.getTime()) / 1000),
    ),
  };
}

export function invitationTokenHash(token: string): string {
  return hashInvitationToken(token);
}

export function isNewsroomRole(role: string): role is "admin" | "editor" | "journalist" {
  return isAllowedRole(role);
}

export type AdminInvitationRow = {
  id: string;
  email: string;
  role: string;
  status: NewsroomInvitationStatus;
  emailDeliveryStatus: string;
  createdAt: Date;
  expiresAt: Date;
  invitedBy: string;
  invitedByName: string;
  invitedByEmail: string;
  acceptedBy?: string;
  acceptedUserName?: string;
  resendCount: number;
};

export async function listAdminInvitations(input: {
  search?: string;
  role?: string;
  status?: string;
  from?: Date;
  to?: Date;
  page?: number;
  pageSize?: number;
}) {
  await connect();
  await expireInvitations();
  const pageSize = Math.min(50, Math.max(1, input.pageSize ?? 20));
  const page = Math.max(1, input.page ?? 1);
  const filter: Record<string, unknown> = {};
  if (input.search?.trim()) {
    const safeSearch = input.search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.email = { $regex: safeSearch, $options: "i" };
  }
  if (input.role && isAllowedRole(input.role)) filter.role = input.role;
  const statuses: NewsroomInvitationStatus[] = ["pending", "accepted", "declined", "expired", "revoked"];
  if (input.status && statuses.includes(input.status as NewsroomInvitationStatus)) {
    filter.status = input.status as NewsroomInvitationStatus;
  }
  if (input.from || input.to) {
    filter.createdAt = {
      ...(input.from ? { $gte: input.from } : {}),
      ...(input.to ? { $lte: input.to } : {}),
    };
  }
  const [docs, total, counts, failures] = await Promise.all([
    collections.invites
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    collections.invites.countDocuments(filter),
    Promise.all(
      statuses.map((status) =>
        collections.invites.countDocuments({ status: status as NewsroomInvitationStatus }),
      ),
    ),
    collections.invites.countDocuments({ emailDeliveryStatus: "failed" }),
  ]);
  const userIds = [
    ...docs.map((doc) => doc.invitedBy),
    ...docs.map((doc) => doc.acceptedBy).filter((id): id is ObjectId => Boolean(id)),
  ];
  const users = userIds.length
    ? await collections.users
        .find({ _id: { $in: userIds } }, { projection: { name: 1, email: 1 } })
        .toArray()
    : [];
  const userById = new Map(users.map((user) => [String(user._id), user]));
  return {
    page,
    pageSize,
    total,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    stats: {
      total: counts.reduce((sum, count) => sum + count, 0),
      pending: counts[0],
      accepted: counts[1],
      declined: counts[2],
      expired: counts[3],
      revoked: counts[4],
      emailFailures: failures,
    },
    invitations: docs.map((doc): AdminInvitationRow => {
      const inviter = userById.get(String(doc.invitedBy));
      const accepted = doc.acceptedBy ? userById.get(String(doc.acceptedBy)) : undefined;
      return {
        id: String(doc._id),
        email: doc.email,
        role: doc.role,
        status: doc.status,
        emailDeliveryStatus: doc.emailDeliveryStatus,
        createdAt: doc.createdAt,
        expiresAt: doc.expiresAt,
        invitedBy: String(doc.invitedBy),
        invitedByName: inviter?.name || inviter?.email || "Former administrator",
        invitedByEmail: inviter?.email || "",
        ...(doc.acceptedBy ? { acceptedBy: String(doc.acceptedBy) } : {}),
        ...(accepted ? { acceptedUserName: accepted.name || accepted.email } : {}),
        resendCount: doc.resendCount ?? 0,
      };
    }),
  };
}
