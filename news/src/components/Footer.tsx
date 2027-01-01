import Link from "next/link";
import { Suspense } from "react";
import { getNavSections } from "@/lib/api";
import NewsletterBanner from "./NewsletterBanner";
import CookiePrefsLink from "./CookiePrefsLink";
import { BUSINESS_DETAILS } from "@/lib/business";
import { getSessionUser } from "@/lib/auth";
import InstallAppButton from "./InstallApp";

async function FooterSections() {
  const sections = await getNavSections();
  return (
    <ul className="footer-links two">
      {(sections ?? []).map((section) => (
        <li key={section.slug}>
          <Link href={`/${section.slug}`}>{section.name}</Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Footer() {
  const user = await getSessionUser();
  return (
    <>
      <Suspense fallback={null}>
        <NewsletterBanner signedIn={Boolean(user)} />
      </Suspense>

      <footer className="footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-dark.png" alt="Good Morning Indian" width="1456" height="121" className="brand-logo" />
            <p>
              An independent daily covering the world, business, technology and culture.
            </p>
          </div>
          <div>
            <h3 className="footer-heading">Sections</h3>
            <Suspense>
              <FooterSections />
            </Suspense>
          </div>
          <div>
            <h3 className="footer-heading">Business Information</h3>
            <ul className="footer-links footer-business">
              <li>{BUSINESS_DETAILS.name}</li>
              <li>Owned and operated by {BUSINESS_DETAILS.proprietor}</li>
              <li>
                Email:{" "}
                <a href="mailto:desk@goodmorningindian.com">desk@goodmorningindian.com</a>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="footer-heading">Explore</h3>
            <ul className="footer-links">
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <Link href="/search">Search the archive</Link>
              </li>
              <li>
                <Link href="/newsletters">All newsletters</Link>
              </li>
              <li>
                <Link href="/web-stories">Web Stories</Link>
              </li>
              <li>
                <Link href="/subscribe">Subscription plans</Link>
              </li>
              <li>
                <a href="#top">Back to top</a>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="footer-heading">Policies</h3>
            <ul className="footer-links">
              <li>
                <Link href="/about">About Us</Link>
              </li>
              <li>
                <Link href="/contact">Contact Us</Link>
              </li>
              <li>
                <Link href="/ownership-disclosure">Ownership disclosure</Link>
              </li>
              <li>
                <Link href="/privacy-policy">Privacy policy</Link>
              </li>
              <li>
                <Link href="/terms">Terms &amp; Conditions</Link>
              </li>
              <li>
                <Link href="/disclaimer">Disclaimer</Link>
              </li>
              <li>
                <Link href="/editorial-policy">Editorial policy</Link>
              </li>
              <li>
                <Link href="/corrections-policy">Corrections policy</Link>
              </li>
              <li>
                <Link href="/fact-checking-policy">Fact-checking policy</Link>
              </li>
              <li>
                <Link href="/cookie-policy">Cookie policy</Link>
              </li>
              <li>
                <Link href="/refund-policy">Refund and Cancellation Policy</Link>
              </li>
              <li>
                <a href="/sitemap.xml">XML sitemap</a>
              </li>
              <li>
                <Link href="/sitemap">HTML sitemap</Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© Good Morning Indian</span>
          <InstallAppButton />
          <CookiePrefsLink />
          <span>Photos: picsum.photos · Market figures are samples · Weather by WeatherAPI.com</span>
        </div>
      </footer>
    </>
  );
}
