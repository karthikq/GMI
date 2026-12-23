"use client";

import { usePathname } from "next/navigation";
import { ScrollReveal } from "@/components/ScrollReveal";
import SubscribeForm from "./SubscribeForm";

// The Morning Briefing signup band rendered above the footer site-wide —
// hidden on /newsletters itself where the reader is already managing picks.
export default function NewsletterBanner({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/newsletters") || pathname === "/analytics") return null;

  return (
    <ScrollReveal
      as="section"
      id="subscribe"
      className="newsletter"
      enabled={pathname === "/"}
    >
      <div className="container newsletter-inner">
        <div>
          <span className="kicker">The morning briefing</span>
          <h2>The day, before it starts. In one email.</h2>
          <p>
            Every weekday before 7am: the five stories that matter, the markets at a glance and one
            piece worth your full attention. No ads.
          </p>
        </div>
        <SubscribeForm signedIn={signedIn} />
      </div>
    </ScrollReveal>
  );
}
