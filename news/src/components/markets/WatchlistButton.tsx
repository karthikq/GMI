"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toggleWatchlist } from "@/app/markets/actions";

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

  if (!signedIn) {
    return (
      <Link href="/signin" className="quote-action" title="Sign in to save instruments">
        ☆ Watchlist
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={`quote-action${on ? " active" : ""}`}
      disabled={pending}
      aria-pressed={on}
      onClick={() =>
        startTransition(async () => {
          const res = await toggleWatchlist(slug);
          if (typeof res.watching === "boolean") setOn(res.watching);
        })
      }
    >
      {on ? "★ Watching" : "☆ Watchlist"}
    </button>
  );
}
