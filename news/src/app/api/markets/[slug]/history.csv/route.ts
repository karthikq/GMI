import { getSessionUser } from "@/lib/auth";
import { instrumentBySlug, planAtLeast } from "@/lib/markets";
import { marketDaily } from "@/lib/marketData";

// GET /api/markets/[slug]/history.csv?from=YYYY-MM-DD&to=YYYY-MM-DD
// Historical OHLC export — Premium Plus entitlement, enforced server-side.
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const inst = instrumentBySlug(slug);
  if (!inst) return new Response("Unknown instrument.", { status: 404 });
  const user = await getSessionUser();
  if (!planAtLeast(user?.plan, "premium-plus")) {
    return new Response("Historical data export needs a Premium Plus plan.", { status: 403 });
  }
  const url = new URL(request.url);
  const from = Date.parse(url.searchParams.get("from") ?? "");
  const to = Date.parse(url.searchParams.get("to") ?? "");
  const { points } = await marketDaily(inst);
  const rows = points.filter(
    (p) =>
      (Number.isNaN(from) || p.t >= from) &&
      (Number.isNaN(to) || p.t <= to + 86_400_000),
  );
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const csv = [
    "date,open,high,low,close,volume",
    ...rows.map(
      (p) => `${day(p.t)},${p.o ?? ""},${p.h ?? ""},${p.l ?? ""},${p.c},${p.v ?? ""}`,
    ),
  ].join("\n");
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${inst.slug}-history.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
