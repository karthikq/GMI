import { randomUUID } from "node:crypto";
import { collections, connect } from "@/lib/db";
import { articleSourceVersion } from "@/lib/articleTranslations";
import {
  isAuthorizedTranslationWorker,
  unauthorizedWorkerResponse,
} from "@/lib/translationWorkerAuth";

export async function POST(request: Request) {
  if (!isAuthorizedTranslationWorker(request)) return unauthorizedWorkerResponse();
  if (process.env.TRANSLATION_ENABLED !== "true") {
    return Response.json({ error: "Article translation is disabled." }, { status: 503 });
  }
  if (!process.env.TRANSLATION_MODEL) {
    return Response.json({ error: "No compatible translation model is configured." }, { status: 503 });
  }
  const body = await request.json().catch(() => null) as { workerId?: string } | null;
  const workerId = body?.workerId?.slice(0, 100);
  if (!workerId) return Response.json({ error: "workerId is required." }, { status: 400 });
  await connect();

  const now = new Date();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await collections.translationJobs.findOneAndUpdate(
      {
        $or: [
          { status: "pending", nextAttemptAt: { $lte: now } },
          {
            status: "processing",
            $or: [
              { leaseExpiresAt: { $exists: false } },
              { leaseExpiresAt: { $lte: now } },
            ],
          },
        ],
      },
      {
        $set: {
          status: "processing",
          workerId,
          leaseToken: randomUUID(),
          leaseExpiresAt: new Date(now.getTime() + 5 * 60_000),
          startedAt: now,
          updatedAt: now,
        },
      },
      { sort: { priority: -1, createdAt: 1 }, returnDocument: "after" },
    );
    const job = result?.value;
    if (!job) return Response.json({ job: null });
    const article = await collections.articles.findOne(
      { _id: job.articleId },
      {
        projection: {
          title: 1,
          dek: 1,
          lead: 1,
          summary: 1,
          body: 1,
          seo: 1,
          seoTitle: 1,
          seoDescription: 1,
          poll: 1,
          quiz: 1,
          imageAlt: 1,
          imageCaption: 1,
          images: 1,
          pullQuote: 1,
          imageCaptions: 1,
          image: 1,
          updatedAt: 1,
          publishedAt: 1,
        },
      },
    );
    if (!article || articleSourceVersion(article) !== job.sourceVersion) {
      await collections.translationJobs.updateOne(
        { _id: job._id, leaseToken: job.leaseToken },
        {
          $set: { status: "cancelled", updatedAt: new Date() },
          $unset: { leaseToken: "", leaseExpiresAt: "", workerId: "" },
        },
      );
      await collections.articleTranslations.updateOne(
        { articleId: job.articleId, language: job.language },
        { $set: { status: "outdated", updatedAt: new Date() } },
      );
      continue;
    }

    return Response.json({
      job: {
        id: String(job._id),
        articleId: String(job.articleId),
        language: job.language,
        sourceVersion: job.sourceVersion,
        leaseToken: job.leaseToken,
        content: article,
      },
    });
  }
  return Response.json({ job: null });
}
