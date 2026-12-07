"use client";

// Recent searches live in localStorage — the app has no account-based search
// history today. Capped at eight entries, most recent first.
//
// Reads go through a tiny external store so components can subscribe with
// useSyncExternalStore: the server snapshot is always empty and the client
// snapshot is populated lazily from localStorage (the canonical pattern for
// client-only data — no mount effect, no hydration flash).
const KEY = "gmi.recent-searches";
const MAX = 8;

const listeners = new Set<() => void>();
let cache: string[] | null = null;

export function getRecentSearches(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

export function subscribeRecentSearches(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function recentSearchesSnapshot(): string[] {
  cache ??= getRecentSearches();
  return cache;
}

const EMPTY_RECENTS: string[] = [];
export const recentSearchesServerSnapshot = (): string[] => EMPTY_RECENTS;

function write(items: string[]) {
  cache = items.slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage unavailable — recents are a nicety, never a blocker.
  }
  for (const listener of listeners) listener();
}

export function addRecentSearch(query: string) {
  const q = query.trim();
  if (q.length < 2) return;
  write([q, ...getRecentSearches().filter((item) => item.toLowerCase() !== q.toLowerCase())]);
}

export function removeRecentSearch(query: string) {
  write(getRecentSearches().filter((item) => item !== query));
}

export function clearRecentSearches() {
  write([]);
}
