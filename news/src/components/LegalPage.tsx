import type { ReactNode } from "react";

// Shared layout for the legal, editorial-policy and information pages: the
// single-column interior with a kicker head — same shape as the directory
// pages, so the policy pages look like part of the newspaper.
export default function LegalPage({
  kicker,
  title,
  intro,
  updated,
  children,
}: {
  kicker: string;
  title: string;
  intro?: string;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <div className="interior single legal-page">
      <header className="dir-head">
        <p className="kicker">{kicker}</p>
        <h1>{title}</h1>
        {intro ? <p className="dek">{intro}</p> : null}
        {updated ? (
          <p className="side-note">Last updated {updated}.</p>
        ) : null}
      </header>
      <div className="legal-body">{children}</div>
    </div>
  );
}
