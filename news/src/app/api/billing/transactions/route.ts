import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getBillingTransactions } from "@/lib/billing";

const SORTS = new Set(["date_desc", "date_asc", "amount_desc", "amount_asc"]);
const STATUSES = new Set(["all", "paid", "failed", "refunded", "pending"]);

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to view billing history." }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const year = params.get("year") ?? "all";
  const status = (params.get("status") ?? "all").toLowerCase();
  const sort = params.get("sort") ?? "date_desc";
  const page = Number(params.get("page") ?? "1");
  const pageSize = Number(params.get("pageSize") ?? "10");
  if (
    (year !== "all" &&
      (!/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > 2100)) ||
    !STATUSES.has(status) ||
    !SORTS.has(sort) ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100_000 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    return NextResponse.json({ error: "Invalid billing history filters." }, { status: 400 });
  }
  try {
    const result = await getBillingTransactions(user.id, {
      page,
      pageSize,
      search: params.get("q") ?? "",
      status,
      year,
      sort,
    });
    return NextResponse.json(result, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    console.error("[billing-transactions] Could not load payment history.", error);
    return NextResponse.json(
      { error: "Payment history is temporarily unavailable." },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
}
