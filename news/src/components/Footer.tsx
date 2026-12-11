import Link from "next/link";
import { Suspense } from "react";
import { getServerI18n } from "@/i18n/server";
import { getNavSections } from "@/lib/api";
import NewsletterBanner from "./NewsletterBanner";
import CookiePrefsLink from "./CookiePrefsLink";

async function FooterSections() {
  const sections = await getNavSections();
  const { language, i18n } = await getServerI18n(["navigation"]);
  const t = i18n.getFixedT(language, "navigation");
  return (
    <ul className="footer-links two">
      {(sections ?? []).map((section) => (
        <li key={section.slug}>
          <Link href={`/${section.slug}`}>
            {t(`sections.${section.slug}`, { defaultValue: section.name })}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function Footer() {
  const { language, i18n } = await getServerI18n(["common", "navigation"]);
  const tCommon = i18n.getFixedT(language, "common");
  const tNav = i18n.getFixedT(language, "navigation");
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
              {tCommon("chrome.brandBlurb")}
            </p>
          </div>
          <div>
            <h3 className="footer-heading">{tCommon("chrome.sections")}</h3>
            <Suspense>
              <FooterSections />
            </Suspense>
          </div>
          <div>
            <h3 className="footer-heading">{tCommon("chrome.explore")}</h3>
            <ul className="footer-links">
              <li>
                <Link href="/">{tCommon("chrome.frontPage")}</Link>
              </li>
              <li>
                <Link href="/search">{tNav("nav.searchArchive")}</Link>
              </li>
              <li>
                <Link href="/newsletters">{tCommon("chrome.allNewsletters")}</Link>
              </li>
              <li>
                <a href="#top">{tCommon("chrome.backToTop")}</a>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="footer-heading">{tCommon("chrome.policies")}</h3>
            <ul className="footer-links">
              <li>
                <Link href="/about-us">{tCommon("footer.about")}</Link>
              </li>
              <li>
                <Link href="/contact-us">{tCommon("footer.contact")}</Link>
              </li>
              <li>
                <Link href="/privacy-policy">{tCommon("footer.privacy")}</Link>
              </li>
              <li>
                <Link href="/terms-and-conditions">{tCommon("footer.terms")}</Link>
              </li>
              <li>
                <Link href="/disclaimer">{tCommon("footer.disclaimer")}</Link>
              </li>
              <li>
                <Link href="/editorial-policy">{tCommon("footer.editorialPolicy")}</Link>
              </li>
              <li>
                <Link href="/corrections-policy">{tCommon("footer.corrections")}</Link>
              </li>
              <li>
                <Link href="/cookie-policy">{tCommon("footer.cookiePolicy")}</Link>
              </li>
              <li>
                <Link href="/refund-policy">{tCommon("footer.refundPolicy")}</Link>
              </li>
              <li>
                <Link href="/sitemap">{tCommon("chrome.sitemap")}</Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© Good Morning Indian</span>
          <CookiePrefsLink />
          <span>{tCommon("chrome.credits")}</span>
        </div>
      </footer>
    </>
  );
}
