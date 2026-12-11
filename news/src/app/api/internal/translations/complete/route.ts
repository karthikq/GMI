import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { articleSourceVersion } from "@/lib/articleTranslations";
import {
  isAuthorizedTranslationWorker,
  unauthorizedWorkerResponse,
} from "@/lib/translationWorkerAuth";

type TranslationResult = {
  title: string;
  standfirst?: string;
  lead?: string;
  summary?: string;
  content?: object;
  seoTitle?: string;
  seoDescription?: string;
  imageAlt?: string;
  imageCaption?: string;
  pullQuote?: string;
  poll?: object;
  quiz?: object;
  imageCaptions?: object;
};

function validResult(value: unknown): value is TranslationResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const result = value as Record<string, unknown>;
  for (const key of ["title", "standfirst", "lead", "summary", "seoTitle", "seoDescription", "imageAlt", "imageCaption", "pullQuote"]) {
    if (result[key] !== undefined && (typeof result[key] !== "string" || result[key].length > 20_000)) {
      return false;
    }
  }
  for (const key of ["content", "poll", "quiz", "imageCaptions"]) {
    if (result[key] !== undefined && (!result[key] || typeof result[key] !== "object")) {
      return false;
    }
  }
  if (typeof result.title !== "string" || !result.title.trim()) return false;
  try {
    return JSON.stringify(result).length <= 4_000_000;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isAuthorizedTranslationWorker(request)) return unauthorizedWorkerResponse();
  await connect();
  const body = await request.json().catch(() => null) as {
    jobId?: string;
    leaseToken?: string;
    result?: unknown;
    durationMs?: number;
  } | null;
  if (!body?.jobId || !ObjectId.isValid(body.jobId) || !body.leaseToken || !validResult(body.result)) {
    return Response.json({ error: "Invalid translation submission." }, { status: 400 });
  }

  const job = await collections.translationJobs.findOne({
    _id: new ObjectId(body.jobId),
    status: "processing",
    leaseToken: body.leaseToken,
  });
  if (!job) return Response.json({ error: "Job lease is no longer valid." }, { status: 409 });

  const article = await collections.articles.findOne(
    { _id: job.articleId },
    { projection: { title: 1, dek: 1, lead: 1, summary: 1, body: 1, seo: 1, seoTitle: 1, seoDescription: 1, poll: 1, quiz: 1, image: 1, imageAlt: 1, imageCaption: 1, images: 1, imageCaptions: 1, pullQuote: 1, updatedAt: 1 } },
  );
  if (!article || articleSourceVersion(article) !== job.sourceVersion) {
    await collections.translationJobs.updateOne(
      { _id: job._id, leaseToken: body.leaseToken },
      {
        $set: { status: "cancelled", updatedAt: new Date() },
        $unset: { leaseToken: "", leaseExpiresAt: "", workerId: "" },
      },
    );
    await collections.articleTranslations.updateOne(
      { articleId: job.articleId, language: job.language },
      { $set: { status: "outdated", updatedAt: new Date() } },
    );
    return Response.json({ error: "Source article changed while translating." }, { status: 409 });
  }

  const now = new Date();
  const result = body.result;
  const durationMs = Math.max(0, Math.min(60 * 60_000, Number(body.durationMs) || 0));
  await collections.articleTranslations.updateOne(
    { articleId: job.articleId, language: job.language },
    {
      $set: {
        articleId: job.articleId,
        language: job.language,
        sourceLanguage: "en",
        sourceVersion: job.sourceVersion,
        title: result.title,
        standfirst: result.standfirst ?? "",
        lead: result.lead ?? "",
        summary: result.summary ?? "",
        ...(result.content !== undefined ? { content: result.content } : {}),
        ...(result.seoTitle !== undefined ? { seoTitle: result.seoTitle } : {}),
        ...(result.seoDescription !== undefined ? { seoDescription: result.seoDescription } : {}),
        ...(result.imageAlt !== undefined ? { imageAlt: result.imageAlt } : {}),
        ...(result.imageCaption !== undefined ? { imageCaption: result.imageCaption } : {}),
        ...(result.pullQuote !== undefined ? { pullQuote: result.pullQuote } : {}),
        ...(result.poll !== undefined ? { poll: result.poll } : {}),
        ...(result.quiz !== undefined ? { quiz: result.quiz } : {}),
        ...(result.imageCaptions !== undefined ? { imageCaptions: result.imageCaptions } : {}),
        status: "translated",
        provider: "local-onnx",
        reviewedBy: null,
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
  const claimed = await collections.translationJobs.updateOne(
    { _id: job._id, status: "processing", leaseToken: body.leaseToken },
    {
      $set: {
        status: "completed",
        durationMs,
        updatedAt: now,
      },
      $unset: { leaseToken: "", leaseExpiresAt: "", workerId: "" },
    },
  );
  if (!claimed.modifiedCount) {
    return Response.json({ error: "Job lease expired before completion." }, { status: 409 });
  }
  return Response.json({ ok: true, status: "translated" });
}
