import { collections, connect } from "@/lib/db";
import {
  isAuthorizedTranslationWorker,
  unauthorizedWorkerResponse,
} from "@/lib/translationWorkerAuth";

export async function POST(request: Request) {
  if (!isAuthorizedTranslationWorker(request)) return unauthorizedWorkerResponse();
  await connect();
  const body = await request.json().catch(() => null) as {
    workerId?: string;
    model?: string;
    modelLoaded?: boolean;
    device?: string;
  } | null;
  if (
    !body?.workerId ||
    body.workerId.length > 100 ||
    !process.env.TRANSLATION_MODEL ||
    body.model !== process.env.TRANSLATION_MODEL ||
    typeof body.modelLoaded !== "boolean" ||
    !["cpu", "cuda", "offline"].includes(body.device ?? "")
  ) {
    return Response.json({ error: "Invalid worker heartbeat." }, { status: 400 });
  }
  const now = new Date();
  await collections.translationWorkers.updateOne(
    { workerId: body.workerId },
    {
      $set: {
        workerId: body.workerId,
        model: body.model,
        modelLoaded: body.modelLoaded,
        device: body.device,
        lastSeenAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
  return Response.json({ ok: true });
}
