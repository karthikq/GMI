"use client";

// Discovery-page recent searches — localStorage-backed chips with a clear
// action. Renders nothing when the store is empty.
import Link from "next/link";
import { useSyncExternalStore } from "react";
import {
  clearRecentSearches,
  recentSearchesServerSnapshot,
  recentSearchesSnapshot,
  subscribeRecentSearches,
} from "@/lib/recentSearches";

export default function RecentSearches() {
  const items = useSyncExternalStore(
    subscribeRecentSearches,
    recentSearchesSnapshot,
    recentSearchesServerSnapshot,
  );

  if (!items.length) return null;

  return (
    <section className="srch-discovery-block">
      <div className="srch-discovery-head">
        <h2>Recent searches</h2>
        <button type="button" className="srch-drop-clear" onClick={clearRecentSearches}>
          Clear
        </button>
      </div>
      <ul className="srch-topic-list">
        {items.map((term) => (
          <li key={term}>
            <Link href={`/search?q=${encodeURIComponent(term)}`} className="srch-topic">
              {term}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
