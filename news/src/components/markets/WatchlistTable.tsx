"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import styles from "./WatchlistTable.module.css";

type Item = {
  slug: string;
  symbol: string;
  displayName: string;
  exchange: string;
  assetType: string;
  currency: string;
  price: number | null;
  changePct: number | null;
  marketState: string;
  activeAlertCount: number;
  createdAt: string;
};

export default function WatchlistTable() {
  const [items, setItems] = useState<Item[]>([]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recent");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/markets/watchlist")
      .then(async (res) => {
        const data = await res.json() as { items?: Item[]; error?: string };
        if (!res.ok) throw new Error(data.error ?? "Couldn't load watchlist.");
        setItems(data.items ?? []);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Couldn't load watchlist."));
  }, []);

  const visible = useMemo(() => {
    const filtered = items.filter((item) =>
      `${item.symbol} ${item.displayName}`.toLowerCase().includes(query.toLowerCase()),
    );
    return [...filtered].sort((a, b) => {
      if (sort === "name") return a.displayName.localeCompare(b.displayName);
      if (sort === "change") return (b.changePct ?? -Infinity) - (a.changePct ?? -Infinity);
      if (sort === "alerts") return b.activeAlertCount - a.activeAlertCount;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [items, query, sort]);

  const remove = async (slug: string) => {
    const previous = items;
    setItems((rows) => rows.filter((row) => row.slug !== slug));
    const res = await fetch(`/api/markets/watchlist/${encodeURIComponent(slug)}`, { method: "DELETE" });
    if (!res.ok) setItems(previous);
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>My market watchlist</h1>
      <div className={styles.controls}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search symbols or names" />
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort watchlist">
          <option value="recent">Recently added</option>
          <option value="name">Name</option>
          <option value="change">% Change</option>
          <option value="alerts">Active alerts</option>
        </select>
      </div>
      {error && <p role="status">{error}</p>}
      {!visible.length ? (
        <div className={styles.empty}>Your watchlist is empty. <Link href="/markets">Browse markets →</Link></div>
      ) : (
        <table className={styles.table}>
          <thead><tr><th>Symbol & name</th><th>Exchange / type</th><th>Last price</th><th>Day change</th><th>Alerts</th><th>Status</th><th /></tr></thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item.slug}>
                <td><Link href={`/markets/${item.slug}`}><strong>{item.symbol}</strong><br />{item.displayName}</Link></td>
                <td><span className={styles.pill}>{item.exchange}</span> <span className={styles.pill}>{item.assetType}</span></td>
                <td className={styles.number}>{item.price == null ? "—" : item.price.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                <td className={`${styles.number} ${(item.changePct ?? 0) >= 0 ? styles.up : styles.down}`}>
                  {item.changePct == null ? "—" : `${item.changePct >= 0 ? "+" : ""}${item.changePct.toFixed(2)}%`}
                </td>
                <td><span className={styles.pill}>{item.activeAlertCount}</span></td>
                <td><span className={styles.pill}>{item.marketState}</span></td>
                <td><button className={styles.remove} aria-label={`Remove ${item.displayName}`} onClick={() => remove(item.slug)}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
