"use client";

import { usePathname } from "next/navigation";
import SubscribeForm from "./SubscribeForm";

// The Morning Briefing signup band rendered above the footer site-wide —
// hidden on /newsletters itself where the reader is already managing picks.
export default function NewsletterBanner({
  signedIn,
  email,
}: {
  signedIn: boolean;
  email?: string;
}) {
  const pathname = usePathname();
  if (pathname?.startsWith("/newsletters") || pathname === "/analytics") return null;

  return (
    <section
      id="subscribe"
      className="newsletter"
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
        <SubscribeForm signedIn={signedIn} email={email} />
      </div>
    </section>
  );
}
