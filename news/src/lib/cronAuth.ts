import { timingSafeEqual } from "node:crypto";

export function isValidBearerToken(secret: string | undefined, authorization: string | null): boolean {
  if (!secret || !authorization) return false;
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  if (!match) return false;
  const expected = Buffer.from(secret);
  const actual = Buffer.from(match[1]);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function cronAuthorizationError(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ error: "Cron authentication is not configured." }, { status: 503 });
  }
  if (!isValidBearerToken(secret, request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  return null;
}
