import { ObjectId } from "mongodb";
import { io } from "next/cache";
import { connection } from "next/server";
import { auth } from "@/auth";
import { collections, connect } from "./db";
import { normalizeRole, type Role } from "./roles";
import { effectivePlan } from "./entitlements";
import { resolveAvatarDetails } from "./avatarSeed";
import type { AvatarStyle } from "./generateAvatarSvg";
import {
  DEFAULT_BEAT_CONFIG,
  DEFAULT_BEAT_DATA,
  isAuthorBeat,
  normalizeBeatConfig,
  normalizeBeatData,
  type AuthorProfileFields,
} from "./authorBeats";

export type SessionUser = {
  id: string;
  email?: string;
  name: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  dob?: string;
  gender?: "male" | "female";
  country?: string;
  state?: string;
  picture?: string;
  avatar?: string;
  avatarUrl?: string | null;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  avatarType?: "uploaded" | "generated";
  // Optional public biography, stored under `profile.bio` and surfaced on the
  // reader profile and public author pages.
  bio?: string;
  googleId?: string;
  emailVerifiedAt?: Date;
  emailVerificationRequired?: boolean;
  // False for accounts created through Google — they have no local password.
  hasPassword: boolean;
  passwordChangedAt?: Date;
  phoneVerifiedAt?: Date;
  createdAt: Date;
  role: Role;
  plan?: string;
  phone?: string;
  // Provider reference and billing end are read by subscription access checks.
  subscription?: {
    id?: string;
    cfId?: string;
    provider?: "cashfree";
    planId?: string;
    status?: string;
    checkoutAbandonedAt?: Date | string;
    currentPeriodEnd?: Date | string;
    expiresAt?: Date | string;
  };
  pendingSubscription?: {
    id?: string;
    cfId?: string;
    provider?: "cashfree";
    planId?: string;
    status?: string;
    checkoutAbandonedAt?: Date | string;
    currentPeriodEnd?: Date | string;
    expiresAt?: Date | string;
  };
  // Desk slugs an editor is assigned to review; absent/empty = all desks.
  desks?: string[];
  // Language preferences
  preferredLanguage?: string;
  detectedCountry?: string;
  preferredNewsletterLanguage?: string;
  preferredNotificationLanguage?: string;
  sportsPredictionBadges?: string[];
} & AuthorProfileFields;

// The NextAuth JWT only carries our Mongo user id; profile fields, role and
// plan are read fresh from the users collection on each request.
export async function getSessionUser(): Promise<SessionUser | null> {
  await connection();
  const session = await auth();
  const id = session?.user?.id;
  if (!id || !ObjectId.isValid(id)) return null;
  try {
    await connect();
    await io();
    const user = await collections.users.findOne({ _id: new ObjectId(id) });
    if (!user) return null;
    const { avatarSeed, avatarStyle } = resolveAvatarDetails(
      user.avatarSeed,
      user.avatarStyle,
      typeof user.email === "string" ? user.email : String(user._id),
    );
    if (!user.avatarSeed || !user.avatarStyle) {
      await collections.users.updateOne(
        { _id: user._id },
        {
          $set: {
            avatarSeed,
            avatarStyle,
            avatarUrl: typeof user.avatarUrl === "string" ? user.avatarUrl : null,
            avatarType: user.avatarType === "uploaded" ? "uploaded" : "generated",
          },
        },
      );
    }
    return {
      id: String(user._id),
      email: typeof user.email === "string" ? user.email : undefined,
      name: user.name,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      dob: user.dob,
      gender: user.gender,
      country: user.country,
      state: user.state,
      picture: user.picture,
      avatar: user.avatar,
      avatarUrl: typeof user.avatarUrl === "string" ? user.avatarUrl : null,
      avatarSeed,
      avatarStyle,
      avatarType: user.avatarType === "uploaded" ? "uploaded" : "generated",
      bio: typeof user.profile?.bio === "string" ? user.profile.bio : undefined,
      googleId: user.googleId,
      emailVerifiedAt: user.emailVerifiedAt,
      emailVerificationRequired: user.emailVerificationRequired,
      hasPassword: Boolean(user.passwordHash),
      passwordChangedAt: user.passwordChangedAt,
      phoneVerifiedAt: user.phoneVerifiedAt,
      createdAt: user.createdAt,
      role: normalizeRole(user.role, user.plan),
      plan: effectivePlan({
        plan: user.plan,
        subscription: user.subscription,
        role: user.role,
      }),
      phone: user.phone,
      subscription: user.subscription,
      pendingSubscription: user.pendingSubscription,
      desks: Array.isArray(user.desks)
        ? user.desks.filter((d): d is string => typeof d === "string")
        : undefined,
      // Language preferences
      preferredLanguage: user.preferredLanguage,
      detectedCountry: user.detectedCountry,
      preferredNewsletterLanguage: user.preferredNewsletterLanguage,
      preferredNotificationLanguage: user.preferredNotificationLanguage,
      sportsPredictionBadges: Array.isArray(user.sportsPredictionBadges)
        ? user.sportsPredictionBadges.filter((badge): badge is string => typeof badge === "string")
        : [],
      beat: isAuthorBeat(user.beat) ? user.beat : "general",
      secondaryBeats: Array.isArray(user.secondaryBeats)
        ? user.secondaryBeats.filter((beat): beat is string => typeof beat === "string")
        : [],
      beatConfig: normalizeBeatConfig(user.beatConfig ?? DEFAULT_BEAT_CONFIG),
      beatData: normalizeBeatData(user.beatData ?? DEFAULT_BEAT_DATA),
    };
  } catch {
    return null;
  }
}
