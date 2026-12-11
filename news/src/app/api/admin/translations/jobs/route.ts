import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "editor")) {
    return Response.json({ error: "Unauthorized." }, { status: 403 });
  }
  await connect();
  const jobs = await collections.translationJobs
    .find({ status: { $in: ["pending", "processing", "failed"] } })
    .sort({ priority: -1, createdAt: -1 })
    .limit(50)
    .project({ status: 1, language: 1, articleId: 1, lastError: 1 })
    .toArray();
  return Response.json({
    jobs: jobs.map((job) => ({
      id: String(job._id),
      status: job.status,
      language: job.language,
      articleId: String(job.articleId),
      error: job.lastError,
    })),
  });
}
