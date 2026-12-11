import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { ENABLED_LANGUAGES, isLanguageEnabled } from "@/lib/languages";
import { articleSourceVersion } from "@/lib/articleTranslations";

const MODEL = process.env.TRANSLATION_MODEL || "Unconfigured";

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === 11000,
  );
}

function isPublished(article: Record<string, unknown>): boolean {
  const date = article.publishedAt;
  return (
    (date instanceof Date && date <= new Date()) ||
    (typeof date === "string" && new Date(date) <= new Date())
  );
}

async function editorialUser() {
  const user = await getSessionUser();
  return user && (user.role === "admin" || user.role === "editor") ? user : null;
}

export async function GET() {
  if (!(await editorialUser())) return Response.json({ error: "Unauthorized." }, { status: 403 });
  await connect();
  const [workers, pendingJobs, failedJobs, completed, durations, byLanguage] = await Promise.all([
    collections.translationWorkers.find({}).sort({ lastSeenAt: -1 }).limit(5).toArray(),
    collections.translationJobs.countDocuments({ status: "pending" }),
    collections.translationJobs.countDocuments({ status: "failed" }),
    collections.translationJobs.countDocuments({ status: "completed" }),
    collections.translationJobs.aggregate([
      { $match: { status: "completed", durationMs: { $gt: 0 } } },
      { $group: { _id: null, averageMs: { $avg: "$durationMs" } } },
    ]).toArray(),
    collections.articleTranslations.aggregate([
      { $group: { _id: "$language", total: { $sum: 1 }, published: { $sum: { $cond: [{ $eq: ["$status", "published"] }, 1, 0] } } } },
    ]).toArray(),
  ]);
  const worker = workers[0];
  const online = Boolean(worker?.lastSeenAt) && Date.now() - new Date(worker.lastSeenAt).getTime() < 90_000;
  return Response.json({
    serviceOnline: online,
    modelLoaded: online && Boolean(worker?.modelLoaded),
    device: online ? worker?.device ?? "unknown" : "offline",
    model: worker?.model ?? MODEL,
    pendingJobs,
    failedJobs,
    completed,
    averageDurationMs: durations[0]?.averageMs ?? null,
    coverage: byLanguage,
  });
}

export async function POST(request: Request) {
  const user = await editorialUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 403 });
  if (process.env.TRANSLATION_ENABLED !== "true") {
    return Response.json({ error: "Article translation is disabled." }, { status: 503 });
  }
  await connect();
  const body = await request.json().catch(() => null) as {
    action?: string;
    translationId?: string;
    title?: string;
    standfirst?: string;
    lead?: string;
    summary?: string;
    seoTitle?: string;
    seoDescription?: string;
    imageAlt?: string;
    imageCaption?: string;
    pullQuote?: string;
    content?: string;
    poll?: string;
    quiz?: string;
    imageCaptions?: string;
    articleId?: string;
    language?: string;
    languages?: string[];
    all?: boolean;
    jobId?: string;
  } | null;
  if (!body) return Response.json({ error: "Invalid request body." }, { status: 400 });

  if (
    ["edit-translation", "approve-translation", "publish-translation"].includes(body.action ?? "")
  ) {
    if (!body.translationId || !ObjectId.isValid(body.translationId)) {
      return Response.json({ error: "Valid translationId is required." }, { status: 400 });
    }
    const translationId = new ObjectId(body.translationId);
    const translation = await collections.articleTranslations.findOne({ _id: translationId });
    if (!translation) return Response.json({ error: "Translation not found." }, { status: 404 });
    const now = new Date();
    if (body.action === "approve-translation") {
      if (translation.status !== "translated" && translation.status !== "awaiting_review") {
        return Response.json({ error: "Only translated content can be approved." }, { status: 409 });
      }
      const approved = await collections.articleTranslations.updateOne(
        { _id: translationId, status: translation.status },
        { $set: { status: "reviewed", reviewedBy: new ObjectId(user.id), reviewedAt: now, updatedAt: now } },
      );
      if (!approved.modifiedCount) {
        return Response.json({ error: "Translation status changed; refresh and try again." }, { status: 409 });
      }
    } else if (body.action === "publish-translation") {
      if (translation.status !== "reviewed") {
        return Response.json({ error: "Approve the translation before publishing it." }, { status: 409 });
      }
      const published = await collections.articleTranslations.updateOne(
        { _id: translationId, status: "reviewed" },
        { $set: { status: "published", publishedAt: now, publishedBy: new ObjectId(user.id), updatedAt: now } },
      );
      if (!published.modifiedCount) {
        return Response.json({ error: "Translation status changed; refresh and try again." }, { status: 409 });
      }
    } else {
      const updates = {
        ...(typeof body.title === "string" ? { title: body.title.trim().slice(0, 1200) } : {}),
        ...(typeof body.standfirst === "string" ? { standfirst: body.standfirst.trim().slice(0, 5000) } : {}),
        ...(typeof body.lead === "string" ? { lead: body.lead.trim().slice(0, 20_000) } : {}),
        ...(typeof body.summary === "string" ? { summary: body.summary.trim().slice(0, 20_000) } : {}),
        ...(typeof body.seoTitle === "string" ? { seoTitle: body.seoTitle.trim().slice(0, 1200) } : {}),
        ...(typeof body.seoDescription === "string" ? { seoDescription: body.seoDescription.trim().slice(0, 5000) } : {}),
        ...(typeof body.imageAlt === "string" ? { imageAlt: body.imageAlt.trim().slice(0, 2000) } : {}),
        ...(typeof body.imageCaption === "string" ? { imageCaption: body.imageCaption.trim().slice(0, 5000) } : {}),
        ...(typeof body.pullQuote === "string" ? { pullQuote: body.pullQuote.trim().slice(0, 5000) } : {}),
      };
      const structuredUpdates: Record<string, unknown> = {};
      for (const [key, field] of [
        ["content", body.content],
        ["poll", body.poll],
        ["quiz", body.quiz],
        ["imageCaptions", body.imageCaptions],
      ] as const) {
        if (typeof field !== "string") continue;
        try {
          const parsed = JSON.parse(field) as unknown;
          if (JSON.stringify(parsed).length > 4_000_000) throw new Error("Too large.");
          structuredUpdates[key] = parsed;
        } catch {
          return Response.json({ error: `Invalid JSON for ${key}.` }, { status: 400 });
        }
      }
      if (!Object.keys(updates).length && !Object.keys(structuredUpdates).length) {
        return Response.json({ error: "No editable translation fields were provided." }, { status: 400 });
      }
      const edited = await collections.articleTranslations.updateOne(
        { _id: translationId, status: { $in: ["translated", "awaiting_review", "reviewed"] } },
        { $set: { ...updates, ...structuredUpdates, status: "translated", reviewedBy: null, updatedAt: now } },
      );
      if (!edited.modifiedCount) {
        return Response.json({ error: "Translation status changed; refresh and try again." }, { status: 409 });
      }
    }
    return Response.json({ ok: true });
  }

  if (body.action === "cancel" || body.action === "retry") {
    if (!body.jobId || !ObjectId.isValid(body.jobId)) {
      return Response.json({ error: "Valid jobId is required." }, { status: 400 });
    }
    const cancelling = body.action === "cancel";
    const result = await collections.translationJobs.updateOne(
      { _id: new ObjectId(body.jobId), status: cancelling ? "pending" : "failed" },
      cancelling
        ? { $set: { status: "cancelled", updatedAt: new Date() } }
        : {
            $set: { status: "pending", attempts: 0, priority: Date.now(), nextAttemptAt: new Date(), updatedAt: new Date() },
            $unset: { leaseExpiresAt: "", leaseToken: "", workerId: "", lastError: "" },
          },
    );
    if (!result.modifiedCount) {
      return Response.json({ error: "Job not found or cannot be changed in its current state." }, { status: 409 });
    }
    if (cancelling) {
      const cancelledJob = await collections.translationJobs.findOne(
        { _id: new ObjectId(body.jobId) },
        { projection: { articleId: 1, language: 1, sourceVersion: 1 } },
      );
      if (cancelledJob) {
        await collections.articleTranslations.updateOne(
          {
            articleId: cancelledJob.articleId,
            language: cancelledJob.language,
            sourceVersion: cancelledJob.sourceVersion,
            status: "pending",
          },
          { $set: { status: "failed", updatedAt: new Date() } },
        );
      }
    }
    return Response.json({ ok: true });
  }

  if (!body.articleId || !ObjectId.isValid(body.articleId)) {
    return Response.json({ error: "Valid articleId is required." }, { status: 400 });
  }
  const article = await collections.articles.findOne({ _id: new ObjectId(body.articleId) });
  if (!article) return Response.json({ error: "Article not found." }, { status: 404 });
  if (!isPublished(article)) {
    return Response.json({ error: "Only published articles can be translated." }, { status: 400 });
  }

  const requested = body.all
    ? ENABLED_LANGUAGES.filter(({ code }) => code !== "en").map(({ code }) => code)
    : Array.isArray(body.languages)
      ? body.languages
      : body.language
        ? [body.language]
        : [];
  const languages = [...new Set(requested)];
  if (!languages.length || languages.some((language) => !isLanguageEnabled(language) || language === "en")) {
    return Response.json({ error: "Select one or more supported regional languages." }, { status: 400 });
  }

  const now = new Date();
  const sourceVersion = articleSourceVersion(article);
  await collections.articleTranslations.updateMany(
    { articleId: article._id, sourceVersion: { $ne: sourceVersion } },
    { $set: { status: "outdated", updatedAt: now } },
  );

  const queued: string[] = [];
  for (const language of languages) {
    const existing = await collections.articleTranslations.findOne({
      articleId: article._id,
      language,
      sourceVersion,
    });
    if (existing && ["pending", "processing", "translated", "awaiting_review", "reviewed", "published"].includes(existing.status)) {
      continue;
    }
    const existingJob = await collections.translationJobs.findOne({
      articleId: article._id,
      language,
      sourceVersion,
    });
    if (existingJob && ["pending", "processing", "completed"].includes(existingJob.status)) continue;

    if (existingJob) {
      await collections.translationJobs.updateOne(
        { _id: existingJob._id },
        {
          $set: { status: "pending", attempts: 0, priority: Date.now(), nextAttemptAt: now, updatedAt: now },
          $unset: { leaseExpiresAt: "", leaseToken: "", workerId: "", lastError: "" },
        },
      );
    } else {
      try {
        await collections.translationJobs.insertOne({
          articleId: article._id,
          language,
          sourceVersion,
          status: "pending",
          attempts: 0,
          priority: Date.now(),
          nextAttemptAt: now,
          createdAt: now,
          updatedAt: now,
        });
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;
        const racedJob = await collections.translationJobs.findOne({
          articleId: article._id,
          language,
          sourceVersion,
        });
        if (racedJob && ["pending", "processing", "completed"].includes(racedJob.status)) {
          continue;
        }
      }
    }

    try {
      await collections.articleTranslations.updateOne(
        { articleId: article._id, language },
        {
          $set: {
            articleId: article._id,
            language,
            sourceLanguage: "en",
            sourceVersion,
            title: "",
            status: "pending",
            provider: "local-onnx",
            reviewedBy: null,
            updatedAt: now,
          },
          $unset: {
            standfirst: "",
            lead: "",
            summary: "",
            content: "",
            seoTitle: "",
            seoDescription: "",
            imageAlt: "",
            imageCaption: "",
            imageCaptions: "",
            pullQuote: "",
            poll: "",
            quiz: "",
            reviewedAt: "",
            publishedAt: "",
            publishedBy: "",
          },
          $setOnInsert: { createdAt: now },
        },
        { upsert: true },
      );
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const current = await collections.articleTranslations.findOne({
        articleId: article._id,
        language,
      });
      if (!current || current.sourceVersion !== sourceVersion) throw error;
    }
    queued.push(language);
  }
  return Response.json({ ok: true, queued });
}
