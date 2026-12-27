import Link from "next/link";
import type { MarketKind, MarketPoint } from "@/lib/markets";
import { formatMarketQuoteValue, formatPercent, formatVolume } from "@/lib/markets";

const PER_PAGE = 15;

export default function HistoryPanel({
  slug,
  points,
  timeZone,
  from,
  to,
  page,
  canExport,
  currency,
  kind,
  convertedToInr,
}: {
  slug: string;
  points: MarketPoint[];
  timeZone: string;
  from?: string;
  to?: string;
  page: number;
  canExport: boolean;
  currency: string;
  kind: MarketKind;
  convertedToInr: boolean;
}) {
  const formatValue = (value: number | null) =>
    formatMarketQuoteValue(value, kind, currency, convertedToInr);
  const dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" });
  const fromMs = from ? Date.parse(from) : NaN;
  const toMs = to ? Date.parse(to) : NaN;
  const filtered = points
    .filter(
      (p) =>
        (Number.isNaN(fromMs) || p.t >= fromMs) &&
        (Number.isNaN(toMs) || p.t <= toMs + 86_400_000),
    )
    .sort((a, b) => b.t - a.t);
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const current = Math.min(Math.max(page, 1), pages);
  const rows = filtered.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  const params = (p: number) => {
    const q = new URLSearchParams({ tab: "history" });
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (p > 1) q.set("hpage", String(p));
    return `?${q.toString()}`;
  };
  const hasVolume = rows.some((p) => p.v != null && p.v > 0);
  const exportUrl = `/api/markets/${slug}/history.csv${from || to ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}` : ""}`;

  return (
    <div className="hist-panel">
      <form method="get" className="hist-filters">
        <input type="hidden" name="tab" value="history" />
        <label>
          From <input type="date" name="from" defaultValue={from} />
        </label>
        <label>
          To <input type="date" name="to" defaultValue={to} />
        </label>
        <button type="submit" className="button">Apply</button>
        {(from || to) && (
          <Link href="?tab=history" className="hist-clear">Clear</Link>
        )}
        <span className="hist-count">{filtered.length} trading days</span>
        {canExport ? (
          <a href={exportUrl} className="quote-action hist-export">Export CSV</a>
        ) : (
          <Link href="/subscribe" className="hist-export-lock" title="Premium Plus feature">
            CSV export · Premium Plus
          </Link>
        )}
      </form>
      <div className="table-wrap">
        <table className="hist-table">
          <thead>
            <tr>
              <th>Date</th>
              <th className="num">Open</th>
              <th className="num">High</th>
              <th className="num">Low</th>
              <th className="num">Close</th>
              <th className="num">Chg</th>
              {hasVolume && <th className="num">Volume</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => {
              const prev = filtered[(current - 1) * PER_PAGE + i + 1];
              const chg = prev ? ((p.c - prev.c) / prev.c) * 100 : null;
              return (
                <tr key={p.t}>
                  <td>{dateFmt.format(p.t)}</td>
                  <td className="num tabular-nums">{formatValue(p.o)}</td>
                  <td className="num tabular-nums">{formatValue(p.h)}</td>
                  <td className="num tabular-nums">{formatValue(p.l)}</td>
                  <td className="num tabular-nums">{formatValue(p.c)}</td>
                  <td className={`num tabular-nums ${chg != null ? (chg >= 0 ? "up" : "down") : ""}`}>
                    {formatPercent(chg)}
                  </td>
                  {hasVolume && <td className="num">{formatVolume(p.v)}</td>}
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={hasVolume ? 7 : 6} className="hist-empty">
                  No rows in this range.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="hist-pages" aria-label="History pages">
          {current > 1 ? <Link href={params(current - 1)}>← Newer</Link> : <span />}
          <span>
            Page {current} of {pages}
          </span>
          {current < pages ? <Link href={params(current + 1)}>Older →</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
