"use client";

import Link from "next/link";
import { MARKET_RANGES, type MarketRange } from "@/lib/markets";
import styles from "./MarketDetail.module.css";

function scrollToChart() {
  const chart = document.getElementById("market-chart");
  if (!chart) return;

  const topPadding =
    Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const top = window.scrollY + chart.getBoundingClientRect().top - topPadding;
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";

  window.scrollTo({ top: Math.max(0, top), behavior });
}

export default function MarketRangeNav({
  slug,
  current,
}: {
  slug: string;
  current: MarketRange;
}) {
  return (
    <nav className={styles.rangeNav} aria-label="Chart range">
      {(Object.keys(MARKET_RANGES) as MarketRange[]).map((range) => (
        <Link
          key={range}
          href={`/markets/${slug}?range=${range}`}
          scroll={false}
          onClick={scrollToChart}
          className={`${styles.rangeButton}${range === current ? ` ${styles.rangeButtonCurrent}` : ""}`}
          aria-current={range === current ? "page" : undefined}
        >
          {range}
        </Link>
      ))}
    </nav>
  );
}
