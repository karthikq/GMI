import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function createPushClaimToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashPushClaimToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function verifyPushClaim(
  token: unknown,
  storedHash: string | undefined,
  keys: { p256dh?: unknown; auth?: unknown },
  storedKeys: { p256dh: string; auth: string } | undefined,
): boolean {
  if (
    typeof keys.p256dh !== "string" ||
    typeof keys.auth !== "string" ||
    !storedKeys ||
    keys.p256dh !== storedKeys.p256dh ||
    keys.auth !== storedKeys.auth
  ) return false;
  if (!storedHash) return true;
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const expected = Buffer.from(storedHash, "hex");
  const provided = Buffer.from(hashPushClaimToken(token), "hex");
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
