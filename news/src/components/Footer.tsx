import Link from "next/link";
import { Suspense } from "react";
import { getNavSections } from "@/lib/api";
import NewsletterBanner from "./NewsletterBanner";
import CookiePrefsLink from "./CookiePrefsLink";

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

export default function Footer() {
  return (
    <>
      <Suspense fallback={null}>
        <NewsletterBanner />
      </Suspense>

      <footer className="footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-dark.png" alt="Good Morning Indian" className="brand-logo" />
            <p>
              An independent daily covering the world, business, technology and culture. All stories
              on this demo site are fictional.
            </p>
          </div>
          <div>
            <h3 className="footer-heading">Sections</h3>
            <Suspense>
              <FooterSections />
            </Suspense>
          </div>
          <div>
            <h3 className="footer-heading">Explore</h3>
            <ul className="footer-links">
              <li>
                <Link href="/">Front page</Link>
              </li>
              <li>
                <Link href="/search">Search the archive</Link>
              </li>
              <li>
                <Link href="/newsletters">All newsletters</Link>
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
                <Link href="/about-us">About us</Link>
              </li>
              <li>
                <Link href="/contact-us">Contact us</Link>
              </li>
              <li>
                <Link href="/privacy-policy">Privacy policy</Link>
              </li>
              <li>
                <Link href="/terms-and-conditions">Terms and conditions</Link>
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
                <Link href="/cookie-policy">Cookie policy</Link>
              </li>
              <li>
                <Link href="/refund-policy">Refund policy</Link>
              </li>
              <li>
                <Link href="/sitemap">Sitemap</Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© Good Morning Indian</span>
          <CookiePrefsLink />
          <span>Photos: picsum.photos · Market figures are samples · Weather by WeatherAPI.com</span>
        </div>
      </footer>
    </>
  );
}
