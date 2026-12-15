import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  try {
    await connect();
    const provider = params.get("provider");
    const status = params.get("status");
    const filter: Record<string, unknown> = { provider: "cashfree" };
    if (provider && provider !== "cashfree") {
      return NextResponse.json({ payments: [] }, { headers: { "cache-control": "no-store" } });
    }
    if (status) filter.status = status;
    const rows = await collections.payments.find(filter).sort({ createdAt: -1 }).limit(500).toArray();
    const userIds = rows
      .map((row) => row.userId)
      .filter((id): id is NonNullable<typeof id> => Boolean(id));
    const users = await collections.users
      .find({ _id: { $in: userIds } })
      .project({ name: 1, email: 1 })
      .toArray();
    const userMap = new Map(users.map((user) => [String(user._id), user]));
    const payments = rows.map((row) => {
      const user = row.userId ? userMap.get(String(row.userId)) : undefined;
      return {
        provider: "cashfree",
        transactionId: String(row.transactionId ?? row.providerPaymentId ?? ""),
        providerPaymentId: row.providerPaymentId,
        userId: row.userId ? String(row.userId) : "",
        customer: user?.name ?? user?.email ?? "—",
        planId: row.planId ?? "",
        amount: row.amount ?? 0,
        currency: row.currency ?? "INR",
        status: row.status ?? "unknown",
        paymentMethod: row.paymentMethod ?? "Cashfree mandate",
        verified: Boolean(row.verified),
        refundStatus: row.refundStatus ?? "none",
        createdAt: row.createdAt,
        legacy: false,
        reconcilable: true,
      };
    });
    return NextResponse.json({ payments }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Payment history is unavailable." }, { status: 500 });
  }
}
