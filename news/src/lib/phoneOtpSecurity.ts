import { createHmac, timingSafeEqual } from "node:crypto";
import type { ObjectId } from "mongodb";

export type VerifiablePhoneChallenge = {
  expiresAt: Date;
  consumedAt: Date | null;
  attemptCount: number;
  deliveryStatus: "accepted" | "failed" | "ambiguous";
};

export function isPhoneChallengeVerifiable(
  challenge: VerifiablePhoneChallenge,
  now: Date,
  maxAttempts: number,
): boolean {
  return challenge.consumedAt === null
    && challenge.expiresAt.getTime() > now.getTime()
    && challenge.attemptCount < maxAttempts
    && (challenge.deliveryStatus === "accepted" || challenge.deliveryStatus === "ambiguous");
}

export function createPhoneOtpDigest(
  secret: string,
  challengeId: string,
  phone: string,
  purpose: string,
  userId: ObjectId | undefined,
  otp: string,
): string {
  return createHmac("sha256", secret)
    .update([challengeId, phone, purpose, userId?.toHexString() ?? "", otp].join("\0"))
    .digest("hex");
}

export function verifyPhoneOtpDigest(
  secret: string,
  challengeId: string,
  phone: string,
  purpose: string,
  userId: ObjectId | undefined,
  otp: string,
  storedDigest: string,
): boolean {
  const expected = createPhoneOtpDigest(secret, challengeId, phone, purpose, userId, otp);
  const expectedBytes = Buffer.from(expected, "hex");
  const storedBytes = Buffer.from(storedDigest, "hex");
  return expectedBytes.length === storedBytes.length
    && timingSafeEqual(expectedBytes, storedBytes);
}
