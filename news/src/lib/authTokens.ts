import { ObjectId } from "mongodb";
import { client, collections, connect } from "./db";
import { createAuthToken, hashAuthToken } from "./authTokenCrypto";

export type AuthTokenPurpose = "email-verification" | "email-change" | "password-reset";

export type AuthTokenDoc = {
  _id?: ObjectId;
  userId: ObjectId;
  tokenHash: string;
  purpose: AuthTokenPurpose;
  targetEmail?: string;
  expiresAt: Date;
  createdAt: Date;
  consumedAt: Date | null;
};

export async function issueAuthToken(
  userId: ObjectId,
  purpose: AuthTokenPurpose,
  ttlMinutes: number,
  targetEmail?: string,
): Promise<string> {
  await connect();
  const now = new Date();
  const token = createAuthToken();
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      await collections.authTokens.updateMany(
        { userId, purpose, consumedAt: null },
        { $set: { consumedAt: now } },
        { session },
      );
      await collections.authTokens.insertOne({
        userId,
        tokenHash: hashAuthToken(token),
        purpose,
        ...(targetEmail ? { targetEmail } : {}),
        expiresAt: new Date(now.getTime() + ttlMinutes * 60_000),
        createdAt: now,
        consumedAt: null,
      }, { session });
    });
  } finally {
    await session.endSession();
  }
  return token;
}

export async function confirmEmailWithToken(token: string): Promise<boolean> {
  await connect();
  const session = client.startSession();
  try {
    let confirmed = false;
    await session.withTransaction(async () => {
      const now = new Date();
      const doc = await collections.authTokens.findOneAndUpdate(
        {
          tokenHash: hashAuthToken(token),
          purpose: { $in: ["email-verification", "email-change"] },
          consumedAt: null,
          expiresAt: { $gt: now },
        },
        { $set: { consumedAt: now } },
        { returnDocument: "after", session },
      );
      if (!doc) return;
      const user = await collections.users.findOne({ _id: doc.userId }, { session });
      if (!user) return;
      if (doc.purpose === "email-change") {
        if (!doc.targetEmail) return;
        const existing = await collections.users.findOne(
          { email: doc.targetEmail, _id: { $ne: doc.userId } },
          { projection: { _id: 1 }, session },
        );
        if (existing) return;
        const changed = await collections.users.updateOne(
          { _id: doc.userId },
          {
            $set: {
              email: doc.targetEmail,
              emailVerifiedAt: now,
              emailVerificationRequired: false,
              updatedAt: now,
            },
          },
          { session },
        );
        if (changed.modifiedCount !== 1) return;
      } else {
        await collections.users.updateOne(
          { _id: doc.userId },
          { $set: { emailVerifiedAt: now, updatedAt: now } },
          { session },
        );
      }
      await collections.authTokens.updateMany(
        {
          userId: doc.userId,
          purpose: doc.purpose,
          consumedAt: null,
        },
        { $set: { consumedAt: now } },
        { session },
      );
      confirmed = true;
    });
    return confirmed;
  } finally {
    await session.endSession();
  }
}

export async function resetPasswordWithToken(
  token: string,
  passwordHash: string,
): Promise<ObjectId | null> {
  await connect();
  const session = client.startSession();
  try {
    let resetUserId: ObjectId | null = null;
    await session.withTransaction(async () => {
      const now = new Date();
      const doc = await collections.authTokens.findOneAndUpdate(
        {
          tokenHash: hashAuthToken(token),
          purpose: "password-reset",
          consumedAt: null,
          expiresAt: { $gt: now },
        },
        { $set: { consumedAt: now } },
        { returnDocument: "after", session },
      );
      if (!doc) return;
      const user = await collections.users.findOne({ _id: doc.userId }, { session });
      if (!user?.passwordHash) return;
      await collections.users.updateOne(
        { _id: doc.userId },
        {
          $set: {
            passwordHash,
            passwordChangedAt: now,
            updatedAt: now,
          },
          $inc: { sessionVersion: 1 },
        },
        { session },
      );
      await collections.authTokens.updateMany(
        {
          userId: doc.userId,
          purpose: "password-reset",
          consumedAt: null,
        },
        { $set: { consumedAt: now } },
        { session },
      );
      resetUserId = doc.userId;
    });
    return resetUserId;
  } finally {
    await session.endSession();
  }
}

