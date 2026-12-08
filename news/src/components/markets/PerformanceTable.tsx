import type { PerformanceRow } from "@/lib/api";
import { formatPercent } from "@/lib/markets";

export default function PerformanceTable({ rows }: { rows: PerformanceRow[] }) {
  if (!rows.length) return null;
  return (
    <section className="perf-block" aria-label="Performance">
      <h3 className="rule-heading">Performance</h3>
      <div className="perf-grid">
        {rows.map((r) => (
          <div key={r.label} className="perf-cell">
            <span className="perf-label">{r.label}</span>
            <span className={`perf-value ${r.value != null && r.value >= 0 ? "up" : r.value != null ? "down" : ""}`}>
              {formatPercent(r.value)}
            </span>
          </div>
        ))}
      </div>
      <p className="side-note">Total return over the period, from actual daily closes.</p>
    </section>
  );
}
