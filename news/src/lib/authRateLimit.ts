import { collections, connect } from "./db";

export async function consumeAuthRateLimit(
  key: string,
  cooldownSeconds: number,
  maxPerWindow: number,
  windowSeconds = 60 * 60,
): Promise<boolean> {
  await connect();
  const now = new Date();
  const cooldownAt = new Date(now.getTime() - cooldownSeconds * 1000);
  const windowAt = new Date(now.getTime() - windowSeconds * 1000);
  try {
    await collections.authRateLimits.updateOne(
      { _id: key },
      {
        $setOnInsert: {
          cooldownAt: new Date(0),
          hourStartedAt: now,
          hourCount: 0,
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        },
      },
      { upsert: true },
    );
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
  }
  const result = await collections.authRateLimits.updateOne(
    {
      _id: key,
      cooldownAt: { $lte: cooldownAt },
      $or: [
        { hourStartedAt: { $lte: windowAt } },
        { hourCount: { $lt: maxPerWindow } },
      ],
    },
    [
      {
        $set: {
          cooldownAt: now,
          hourStartedAt: {
            $cond: [
              { $lte: ["$hourStartedAt", windowAt] },
              now,
              "$hourStartedAt",
            ],
          },
          hourCount: {
            $cond: [
              { $lte: ["$hourStartedAt", windowAt] },
              1,
              { $add: ["$hourCount", 1] },
            ],
          },
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        },
      },
    ],
  );
  return result.modifiedCount === 1;
}
