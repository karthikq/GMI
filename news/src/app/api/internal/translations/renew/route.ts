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
    workerId?: string;
  } | null;
  if (!body?.jobId || !ObjectId.isValid(body.jobId) || !body.leaseToken || !body.workerId) {
    return Response.json({ error: "Invalid lease renewal." }, { status: 400 });
  }
  const now = new Date();
  const renewed = await collections.translationJobs.updateOne(
    {
      _id: new ObjectId(body.jobId),
      status: "processing",
      leaseToken: body.leaseToken,
      workerId: body.workerId,
    },
    { $set: { leaseExpiresAt: new Date(now.getTime() + 5 * 60_000), updatedAt: now } },
  );
  if (!renewed.modifiedCount) {
    return Response.json({ error: "Job lease is no longer valid." }, { status: 409 });
  }
  return Response.json({ ok: true });
}
