"use client";

import { usePathname } from "next/navigation";
import SubscribeForm from "./SubscribeForm";
import styles from "./NewsletterBanner.module.css";

// The Morning Briefing signup band rendered above the footer site-wide —
// hidden on /newsletters itself where the reader is already managing picks.
export default function NewsletterBanner({
  signedIn,
}: {
  signedIn: boolean;
}) {
  const pathname = usePathname();
  if (pathname?.startsWith("/newsletters") || pathname === "/analytics") return null;
  const marketDetail = /^\/markets\/[^/]+\/?$/.test(pathname ?? "");

  return (
    <section
      id="subscribe"
      className={`newsletter${marketDetail ? ` ${styles.marketCompact}` : ""}`}
    >
      <div className="container newsletter-inner">
        <div>
          <span className="kicker">The morning briefing</span>
          <h2>The day, before it starts. In one email.</h2>
          <p>
            Five essential stories, markets at a glance, and one piece worth your full attention—
            before 7am.
          </p>
        </div>
        <SubscribeForm signedIn={signedIn} />
      </div>
    </section>
  );
}
