import { createHmac, randomBytes, randomInt } from "node:crypto";
import { ObjectId, type ClientSession } from "mongodb";
import { client, collections, connect } from "./db";
import { consumeAuthRateLimit } from "./authRateLimit";
import { fast2SmsConfiguration, sendFast2SmsOtp } from "./fast2sms";
import { maskPhoneNumber } from "./phoneNumbers";
import {
  createPhoneOtpDigest,
  isPhoneChallengeVerifiable,
  verifyPhoneOtpDigest,
} from "./phoneOtpSecurity";
import { PhoneAuthError, phoneAuthEnabled, type PhoneAuthPurpose } from "./phoneAuthConfig";

type SmsStatus = "accepted" | "failed" | "ambiguous";

type PhoneChallenge = {
  challengeId: string;
  phone: string;
  userId?: ObjectId;
  purpose: PhoneAuthPurpose;
  transactionId?: string;
  otpDigest: string;
  createdAt: Date;
  expiresAt: Date;
  attemptCount: number;
  resendCount: number;
  deliveryStatus: SmsStatus;
  providerRequestId?: string;
  verifiedAt?: Date;
  consumedAt: Date | null;
};

function integerSetting(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new PhoneAuthError("Phone verification is temporarily unavailable.", 503);
  }
  return parsed;
}

function phoneHash(phone: string): string {
  return createHmac("sha256", process.env.OTP_HMAC_SECRET ?? "")
    .update(`rate-limit\0${phone}`)
    .digest("hex");
}

export function phoneIdentityKey(phone: string): string {
  return createHmac("sha256", process.env.OTP_HMAC_SECRET ?? "")
    .update(`phone-identity\0${phone}`)
    .digest("hex");
}

function smsConfiguration(): { secret: string } {
  const secret = process.env.OTP_HMAC_SECRET ?? "";
  try {
    fast2SmsConfiguration();
  } catch {
    throw new PhoneAuthError("Phone verification is temporarily unavailable.", 503);
  }
  if (Buffer.byteLength(secret, "utf8") < 32) {
    throw new PhoneAuthError("Phone verification is temporarily unavailable.", 503);
  }
  return { secret };
}

async function consumeSmsCounter(
  key: string,
  max: number,
  expiresAt: Date,
): Promise<boolean> {
  const counters = collections.smsUsageCounters;
  try {
    await counters.updateOne(
      { _id: key },
      { $setOnInsert: { count: 0, expiresAt } },
      { upsert: true },
    );
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
  }
  const result = await counters.updateOne(
    { _id: key, count: { $lt: max } },
    { $inc: { count: 1 } },
  );
  return result.modifiedCount === 1;
}

export async function issuePhoneOtp(input: {
  phone: string;
  purpose: PhoneAuthPurpose;
  ipKey: string;
  userId?: string;
  transactionId?: string;
}): Promise<{ challengeId: string; maskedPhone: string; expiresAt: Date; otpLength: number }> {
  if (!phoneAuthEnabled(input.purpose)) {
    throw new PhoneAuthError("Phone verification is temporarily unavailable.", 503);
  }
  const config = smsConfiguration();
  const now = new Date();
  const phoneKey = phoneHash(input.phone);
  const userId = input.userId ? new ObjectId(input.userId) : undefined;
  const cooldown = integerSetting("SMS_RESEND_COOLDOWN_SECONDS", 60, 60, 3600);
  const per15Minutes = integerSetting("SMS_MAX_SENDS_PER_15_MINUTES", 3, 1, 3);
  const perHour = integerSetting("SMS_MAX_SENDS_PER_HOUR", 5, 1, 5);
  const limitChecks = [
    consumeAuthRateLimit(`sms:ip15:${input.ipKey}`, cooldown, per15Minutes, 15 * 60),
    consumeAuthRateLimit(`sms:ipHour:${input.ipKey}`, 0, perHour),
    consumeAuthRateLimit(`sms:phone15:${phoneKey}`, cooldown, per15Minutes, 15 * 60),
    consumeAuthRateLimit(`sms:phoneHour:${phoneKey}`, 0, perHour),
  ];
  const accountKey = userId?.toHexString() ?? `phone:${phoneKey}`;
  limitChecks.push(
    consumeAuthRateLimit(`sms:user15:${accountKey}`, cooldown, per15Minutes, 15 * 60),
    consumeAuthRateLimit(`sms:userHour:${accountKey}`, 0, perHour),
  );
  const limits = await Promise.all(limitChecks);
  if (limits.some((allowed) => !allowed)) {
    throw new PhoneAuthError("Too many verification requests. Please wait and try again.", 429);
  }

  const day = now.toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  const dailyAllowed = await consumeSmsCounter(
    `global:day:${day}`,
    integerSetting("SMS_DAILY_SEND_LIMIT", 100, 1, 1_000_000),
    new Date(`${day}T23:59:59.999Z`),
  );
  const monthlyAllowed = await consumeSmsCounter(
    `global:month:${month}`,
    integerSetting("SMS_MONTHLY_SEND_LIMIT", 1000, 1, 10_000_000),
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  );
  if (!dailyAllowed || !monthlyAllowed) {
    throw new PhoneAuthError("The SMS sending limit has been reached. Please try again later.", 429);
  }

  const challengeId = randomBytes(32).toString("base64url");
  const otpLength = integerSetting("SMS_OTP_LENGTH", 6, 6, 6);
  const otp = randomInt(0, 10 ** otpLength).toString().padStart(otpLength, "0");
  const expiresAt = new Date(
    now.getTime() + integerSetting("SMS_OTP_TTL_SECONDS", 300, 60, 300) * 1000,
  );
  const challenge: PhoneChallenge = {
    challengeId,
    phone: input.phone,
    ...(userId ? { userId } : {}),
    purpose: input.purpose,
    ...(input.transactionId ? { transactionId: input.transactionId } : {}),
    otpDigest: createPhoneOtpDigest(
      config.secret,
      challengeId,
      input.phone,
      input.purpose,
      userId,
      otp,
    ),
    createdAt: now,
    expiresAt,
    attemptCount: 0,
    resendCount: 0,
    deliveryStatus: "ambiguous",
    consumedAt: null,
  };

  await connect();
  const session = client.startSession();
  let resendCount = 0;
  try {
    await session.withTransaction(async () => {
      const previous = await collections.phoneAuthChallenges.findOne<PhoneChallenge>(
        {
          phone: input.phone,
          purpose: input.purpose,
          ...(userId ? { userId } : { userId: { $exists: false } }),
        },
        { sort: { createdAt: -1 }, session },
      );
      resendCount = (previous?.resendCount ?? 0) + 1;
      await collections.phoneAuthChallenges.updateMany(
        {
          phone: input.phone,
          purpose: input.purpose,
          consumedAt: null,
          ...(userId ? { userId } : { userId: { $exists: false } }),
        },
        { $set: { consumedAt: now } },
        { session },
      );
      await collections.phoneAuthChallenges.insertOne(
        { ...challenge, resendCount },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  const event = await collections.smsAuthEvents.insertOne({
    kind: "send",
    purpose: input.purpose,
    status: "pending",
    createdAt: now,
  });
  const delivery = await sendFast2SmsOtp(input.phone, otp, String(event.insertedId));
  await collections.phoneAuthChallenges.updateOne(
    { challengeId, consumedAt: null },
    {
      $set: {
        deliveryStatus: delivery.status,
        ...(delivery.requestId ? { providerRequestId: delivery.requestId } : {}),
        ...(delivery.status === "failed" ? { consumedAt: new Date() } : {}),
      },
    },
  );
  try {
    const recorded = await collections.smsAuthEvents.updateOne(
      { _id: event.insertedId },
      {
        $set: {
          status: delivery.status,
          ...(delivery.requestId ? { providerRequestId: delivery.requestId } : {}),
        },
      },
    );
    if (recorded.modifiedCount !== 1) {
      console.warn("[auth-sms] Could not update the SMS delivery event.");
    }
  } catch (error) {
    console.warn("[auth-sms] Could not update the SMS delivery event.", error);
  }
  if (delivery.status === "failed") {
    throw new PhoneAuthError(
      delivery.failure === "insufficient_balance"
        ? "The SMS provider has insufficient balance. Please try again later."
        : "Couldn't send the verification code. Try again later.",
      503,
    );
  }
  return { challengeId, maskedPhone: maskPhoneNumber(input.phone), expiresAt, otpLength };
}

export async function consumePhoneOtp(input: {
  challengeId: string;
  otp: string;
  purpose: PhoneAuthPurpose;
  ipKey: string;
  userId?: string;
}, onConsume?: (
  verified: { phone: string; userId?: ObjectId; transactionId?: string },
  session: ClientSession,
) => Promise<void>): Promise<{ phone: string; userId?: ObjectId; transactionId?: string } | null> {
  if (!phoneAuthEnabled(input.purpose)) {
    throw new PhoneAuthError("Phone verification is temporarily unavailable.", 503);
  }
  const otpLength = integerSetting("SMS_OTP_LENGTH", 6, 6, 6);
  const { secret } = smsConfiguration();
  await connect();
  const maxAttempts = integerSetting("SMS_MAX_VERIFY_ATTEMPTS", 5, 1, 5);
  const ipAllowed = await consumeAuthRateLimit(
    `sms:verify:ip:${input.ipKey}`,
    0,
    maxAttempts,
    15 * 60,
  );
  const challenge = await collections.phoneAuthChallenges.findOne<PhoneChallenge>(
    {
      challengeId: input.challengeId,
      purpose: input.purpose,
    },
    { projection: { phone: 1, userId: 1 } },
  );
  if (!ipAllowed) {
    throw new PhoneAuthError("Too many code attempts. Request a new code and try later.", 429);
  }
  if (challenge) {
    const phoneKey = phoneHash(challenge.phone);
    const accountKey = challenge.userId?.toHexString() ?? `phone:${phoneKey}`;
    const [phoneAllowed, accountAllowed] = await Promise.all([
      consumeAuthRateLimit(`sms:verify:phone:${phoneKey}`, 0, maxAttempts, 15 * 60),
      consumeAuthRateLimit(`sms:verify:user:${accountKey}`, 0, maxAttempts, 15 * 60),
    ]);
    if (!phoneAllowed || !accountAllowed) {
      throw new PhoneAuthError("Too many code attempts. Request a new code and try later.", 429);
    }
  }
  const event = await collections.smsAuthEvents.insertOne({
    kind: "verify",
    purpose: input.purpose,
    status: "pending",
    createdAt: new Date(),
  });
  const session = client.startSession();
  let result: { phone: string; userId?: ObjectId; transactionId?: string } | null = null;
  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const challenge = await collections.phoneAuthChallenges.findOne<PhoneChallenge>(
        {
          challengeId: input.challengeId,
          purpose: input.purpose,
        },
        { session },
      );
      if (!challenge || !isPhoneChallengeVerifiable(challenge, now, maxAttempts)) return;
      if (challenge.userId && (!input.userId || !challenge.userId.equals(input.userId))) return;

      const otpMatches = new RegExp(`^[0-9]{${otpLength}}$`).test(input.otp)
        && verifyPhoneOtpDigest(
          secret,
          challenge.challengeId,
          challenge.phone,
          challenge.purpose,
          challenge.userId,
          input.otp,
          challenge.otpDigest,
        );
      if (!otpMatches) {
        await collections.phoneAuthChallenges.updateOne(
          {
            challengeId: challenge.challengeId,
            consumedAt: null,
            expiresAt: { $gt: now },
            attemptCount: { $lt: maxAttempts },
          },
          {
            $inc: { attemptCount: 1 },
            ...(challenge.attemptCount + 1 >= maxAttempts ? { $set: { consumedAt: now } } : {}),
          },
          { session },
        );
        return;
      }

      const consumed = await collections.phoneAuthChallenges.updateOne(
        {
          challengeId: challenge.challengeId,
          purpose: challenge.purpose,
          phone: challenge.phone,
          otpDigest: challenge.otpDigest,
          consumedAt: null,
          expiresAt: { $gt: now },
          attemptCount: { $lt: maxAttempts },
          ...(challenge.userId ? { userId: challenge.userId } : { userId: { $exists: false } }),
        },
        { $set: { consumedAt: now, verifiedAt: now } },
        { session },
      );
      if (consumed.modifiedCount !== 1) return;

      result = {
        phone: challenge.phone,
        ...(challenge.userId ? { userId: challenge.userId } : {}),
        ...(challenge.transactionId ? { transactionId: challenge.transactionId } : {}),
      };
      if (onConsume) await onConsume(result, session);
    });
    try {
      const recorded = await collections.smsAuthEvents.updateOne(
        { _id: event.insertedId },
        { $set: { status: result ? "verified" : "rejected" } },
      );
      if (recorded.modifiedCount !== 1) {
        console.warn("[auth-sms] Could not update the OTP verification event.");
      }
    } catch (error) {
      console.warn("[auth-sms] Could not update the OTP verification event.", error);
    }
    return result;
  } finally {
    await session.endSession();
  }
}
