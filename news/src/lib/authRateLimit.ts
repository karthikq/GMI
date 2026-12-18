import { collections, connect } from "./db";

export async function consumeAuthRateLimit(
  key: string,
  cooldownSeconds: number,
  maxPerHour: number,
): Promise<boolean> {
  await connect();
  const now = new Date();
  const cooldownAt = new Date(now.getTime() - cooldownSeconds * 1000);
  const hourAt = new Date(now.getTime() - 60 * 60 * 1000);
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
  const result = await collections.authRateLimits.updateOne(
    {
      _id: key,
      cooldownAt: { $lte: cooldownAt },
      $or: [
        { hourStartedAt: { $lte: hourAt } },
        { hourCount: { $lt: maxPerHour } },
      ],
    },
    [
      {
        $set: {
          cooldownAt: now,
          hourStartedAt: {
            $cond: [
              { $lte: ["$hourStartedAt", hourAt] },
              now,
              "$hourStartedAt",
            ],
          },
          hourCount: {
            $cond: [
              { $lte: ["$hourStartedAt", hourAt] },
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
