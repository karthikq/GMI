"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import styles from "./WatchlistButton.module.css";

export default function WatchlistButton({
  slug,
  watching,
  signedIn,
}: {
  slug: string;
  watching: boolean;
  signedIn: boolean;
}) {
  const [on, setOn] = useState(watching);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  if (!signedIn) {
    return (
      <Link href="/signin" className={styles.button} title="Sign in to save instruments">
        ☆ Watch
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={`${styles.button}${on ? ` ${styles.active}` : ""}`}
      disabled={pending}
      aria-pressed={on}
      onClick={() =>
        startTransition(async () => {
          setError("");
          const previous = on;
          setOn(!previous);
          try {
            const res = await fetch(
              on
                ? `/api/markets/watchlist/${encodeURIComponent(slug)}`
                : "/api/markets/watchlist",
              on
                ? { method: "DELETE" }
                : {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ slug }),
                  },
            );
            const data = await res.json() as { watching?: boolean; error?: string };
            if (!res.ok || typeof data.watching !== "boolean") {
              setOn(previous);
              setError(data.error ?? "Couldn't update the watchlist.");
            }
          } catch {
            setOn(previous);
            setError("Couldn't update the watchlist.");
          }
        })
      }
    >
      {on ? "★ Watching" : "☆ Watch"}
      {error && <span className={styles.error} role="status">{error}</span>}
    </button>
  );
}
