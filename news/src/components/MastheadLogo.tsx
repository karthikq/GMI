"use client";

import { usePathname } from "next/navigation";

// The homepage masthead carries the test mark; every other page keeps the
// regular wordmark. The logo has no dark variant, so dark mode reuses the
// same file and CSS flips its colours (see .brand-logo.logo-home).
export default function MastheadLogo() {
  const home = usePathname() === "/";
  const lightSrc = home ? "/logo-home.png" : "/logo.png";
  const darkSrc = home ? "/logo-home.png" : "/logo-dark.png";
  const cls = home ? "brand-logo logo-home" : "brand-logo";
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={lightSrc} alt="Good Morning Indian" className={`${cls} logo-light`} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={darkSrc} alt="" aria-hidden="true" className={`${cls} logo-dark`} />
    </>
  );
}
