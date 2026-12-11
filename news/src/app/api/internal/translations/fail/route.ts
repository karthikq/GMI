import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import {
  isAuthorizedTranslationWorker,
  unauthorizedWorkerResponse,
} from "@/lib/translationWorkerAuth";

export async function POST(request: Request) {
  if (!isAuthorizedTranslationWorker(request)) return unauthorizedWorkerResponse();
  await connect();
  const body = await request.json().catch(() => null) as {
    jobId?: string;
    leaseToken?: string;
    error?: string;
  } | null;
  if (!body?.jobId || !ObjectId.isValid(body.jobId) || !body.leaseToken) {
    return Response.json({ error: "Invalid failure report." }, { status: 400 });
  }
  const job = await collections.translationJobs.findOne({
    _id: new ObjectId(body.jobId),
    status: "processing",
    leaseToken: body.leaseToken,
  });
  if (!job) return Response.json({ error: "Job lease is no longer valid." }, { status: 409 });

  const attempts = job.attempts + 1;
  const maxRetries = Math.max(0, Math.min(10, Number(process.env.TRANSLATION_MAX_RETRIES || 3)));
  const shouldRetry = attempts <= maxRetries;
  const now = new Date();
  await collections.translationJobs.updateOne(
    { _id: job._id, status: "processing", leaseToken: body.leaseToken },
    {
      $set: {
        status: shouldRetry ? "pending" : "failed",
        attempts,
        nextAttemptAt: new Date(now.getTime() + Math.min(60, 2 ** attempts) * 60_000),
        lastError: (body.error || "Translation failed").slice(0, 500),
        updatedAt: now,
      },
      $unset: { leaseToken: "", leaseExpiresAt: "", workerId: "" },
    },
  );
  await collections.articleTranslations.updateOne(
    { articleId: job.articleId, language: job.language, status: { $in: ["pending", "processing"] } },
    { $set: { status: shouldRetry ? "pending" : "failed", updatedAt: now } },
  );
  return Response.json({ ok: true, retrying: shouldRetry });
}
