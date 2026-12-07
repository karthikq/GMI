"use client";

import Link from "next/link";
import { useEffect } from "react";

// Route error boundary — renders a 500 state instead of a hard crash so a
// transient database or API failure never masquerades as a missing page.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] route error:", error);
  }, [error]);

  return (
    <div className="notice">
      <h1>Something went wrong</h1>
      <p>
        We couldn’t load this page right now — it’s usually temporary. Try again, or head back to
        the front page.
      </p>
      <div className="notice-actions">
        <button type="button" className="button" onClick={reset}>
          Try again
        </button>
        <Link href="/" className="button outline">
          Back to the front page
        </Link>
      </div>
    </div>
  );
}
