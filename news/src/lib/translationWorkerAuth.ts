import { timingSafeEqual } from "node:crypto";

export function isAuthorizedTranslationWorker(request: Request): boolean {
  const expected = process.env.TRANSLATION_WORKER_TOKEN ?? "";
  const authorization = request.headers.get("authorization") ?? "";
  const actual = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : request.headers.get("x-api-key") ?? "";
  if (!expected || !actual) return false;
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

export function unauthorizedWorkerResponse(): Response {
  return Response.json({ error: "Unauthorized." }, { status: 401 });
}
