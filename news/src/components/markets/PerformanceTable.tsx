import type { PerformanceRow } from "@/lib/api";
import { formatPercent } from "@/lib/markets";
import styles from "./MarketDetail.module.css";

export default function PerformanceTable({ rows }: { rows: PerformanceRow[] }) {
  if (!rows.length) return null;
  return (
    <section className={styles.performance} aria-label="Performance">
      <h3>Performance</h3>
      <div className={styles.performanceGrid}>
        {rows.map((row) => (
          <div key={row.label} className={styles.performanceCell}>
            <span className={styles.performanceLabel}>{row.label}</span>
            <span className={`${styles.performanceValue} tabular-nums ${row.value != null && row.value >= 0 ? styles.positive : row.value != null ? styles.negative : ""}`}>
              {formatPercent(row.value)}
            </span>
          </div>
        ))}
      </div>
      <p className={styles.performanceNote}>Total return over the period in INR terms.</p>
    </section>
  );
}
