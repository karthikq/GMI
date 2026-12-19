import { timingSafeEqual } from "node:crypto";
import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";

const noStore = { "Cache-Control": "no-store" };

function authorized(request: Request): boolean {
  const expected = process.env.FAST2SMS_WEBHOOK_SECRET ?? "";
  const supplied = request.headers.get("authorization") ?? "";
  if (!expected || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length
    && timingSafeEqual(expectedBytes, suppliedBytes);
}

function deliveryStatus(value: string): "delivered" | "failed" | "pending" | "blocked" {
  const status = value.trim().toLowerCase();
  if (status === "delivered") return "delivered";
  if (status === "blocked") return "blocked";
  if (["failed", "undelivered", "error"].includes(status)) return "failed";
  return "pending";
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json({ ok: false }, { status: 401, headers: noStore });
  }

  let payload: Record<string, unknown>;
  try {
    const body = await request.json() as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ ok: false }, { status: 400, headers: noStore });
    }
    payload = body as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false }, { status: 400, headers: noStore });
  }

  const requestId = typeof payload.request_id === "string" ? payload.request_id.trim() : "";
  const status = typeof payload.status === "string" ? payload.status : "";
  const reference = typeof payload.udf1 === "string" && ObjectId.isValid(payload.udf1)
    ? new ObjectId(payload.udf1)
    : null;
  if (!requestId || requestId.length > 200 || !status || status.length > 40) {
    return Response.json({ ok: false }, { status: 400, headers: noStore });
  }

  const amount = typeof payload.amount_debited === "number" || typeof payload.amount_debited === "string"
    ? Number(payload.amount_debited)
    : Number.NaN;
  await connect();
  await collections.smsAuthEvents.updateOne(
    {
      kind: "send",
      ...(reference
        ? { $or: [{ providerRequestId: requestId }, { _id: reference }] }
        : { providerRequestId: requestId }),
    },
    {
      $set: {
        deliveryStatus: deliveryStatus(status),
        ...(Number.isFinite(amount) && amount >= 0 ? { amountDebited: amount } : {}),
      },
    },
  );
  return Response.json({ ok: true }, { headers: noStore });
}
