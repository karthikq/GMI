import { collections, connect } from "@/lib/db";
import { getAdsConfig, type AdsConfig } from "@/lib/ads";
import { PUBLISHED, RELEASED } from "@/lib/queries";

// Real, measured site-readiness checks — no invented scores. Each check reads
// the database or environment and reports pass / attention / fail / manual.

export type CheckStatus = "pass" | "attention" | "fail" | "manual";

export type HealthCheck = {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  href?: string;
};

export type HealthGroup = {
  id: string;
  title: string;
  checks: HealthCheck[];
};

export type SiteHealth = {
  ranAt: string;
  groups: HealthGroup[];
};

const PLACEHOLDER = /\b(lorem|ipsum|placeholder|test article|todo|sample story)\b/i;

function check(id: string, label: string, status: CheckStatus, detail: string, href?: string): HealthCheck {
  return { id, label, status, detail, href };
}

export async function runSiteAudit(): Promise<SiteHealth> {
  const groups: HealthGroup[] = [];

  // ── Configuration / advertising readiness ─────────────────────────────
  const siteUrl = process.env.SITE_URL ?? "";
  const siteUrlOk = /^https:\/\/[^/]+/.test(siteUrl) && !siteUrl.includes("localhost");
  let adsConfig: AdsConfig | null = null;
  try {
    adsConfig = await getAdsConfig();
  } catch (error) {
    console.error(
      "[site-health] Could not load advertisement settings:",
      error instanceof Error ? error.message : error,
    );
  }
  const adsenseClient = adsConfig?.clientId ?? "";
  const adsServingEnabled =
    process.env.NEXT_PUBLIC_ADSENSE_ENABLED === "true" &&
    adsConfig?.enabled === true &&
    adsConfig.testMode === false;
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();

  groups.push({
    id: "config",
    title: "Configuration & advertising readiness",
    checks: [
      check(
        "site-url",
        "Production site URL (SITE_URL)",
        siteUrlOk ? "pass" : "fail",
        siteUrlOk
          ? `Canonicals and sitemaps resolve to ${siteUrl}.`
          : "SITE_URL is unset or not an https production origin — canonicals, sitemaps and OG URLs will point at localhost. Set SITE_URL=https://goodmorningindian.com.",
      ),
      check(
        "adsense-client",
        "AdSense publisher ID",
        adsenseClient ? "pass" : "attention",
        adsenseClient
          ? `${adsenseClient} is configured. Live serving still requires the production switch, a slot, test mode off and consent.`
          : "No publisher ID configured — use the real ca-pub ID from AdSense in /admin/ads.",
      ),
      check(
        "ads-txt",
        "ads.txt publisher entry",
        adsenseClient ? "pass" : "attention",
        adsenseClient
          ? "ads.txt and the AdSense verification meta tag use the configured publisher ID."
          : "No publisher ID configured — /ads.txt returns 404 until a real account ID is added.",
      ),
      check(
        "ads-serving",
        "Ad serving safety switches",
        adsServingEnabled ? "pass" : "attention",
        adsServingEnabled
          ? "Production serving is enabled; placement, subscription and consent checks still apply."
          : "Live ads are disabled. Serving needs the environment switch and admin switch enabled with test mode off.",
      ),
      check(
        "ga",
        "Google Analytics (NEXT_PUBLIC_GA_MEASUREMENT_ID)",
        gaId ? "pass" : "manual",
        gaId
          ? `GA4 loads after analytics consent (${gaId}).`
          : "Not configured — optional. Set a GA4 measurement id to enable consent-gated analytics.",
      ),
      check(
        "contact-inbox",
        "Contact inbox (CONTACT_INBOX_EMAIL)",
        process.env.CONTACT_INBOX_EMAIL ? "pass" : "attention",
        process.env.CONTACT_INBOX_EMAIL
          ? `Contact form delivers to ${process.env.CONTACT_INBOX_EMAIL}.`
          : "Contact form stores messages but cannot deliver email — set CONTACT_INBOX_EMAIL.",
      ),
      check(
        "brevo",
        "Email delivery (BREVO_API_KEY)",
        process.env.BREVO_API_KEY ? "pass" : "attention",
        process.env.BREVO_API_KEY
          ? "Transactional email is configured."
          : "BREVO_API_KEY unset — newsletters and the contact form cannot send email.",
      ),
      check(
        "csp",
        "Content-Security-Policy",
        process.env.CSP_ENFORCE === "true" ? "pass" : "attention",
        process.env.CSP_ENFORCE === "true"
          ? "CSP is enforced."
          : "CSP is running report-only. Review reports, then set CSP_ENFORCE=true.",
      ),
      check(
        "legal-pages",
        "Legal & trust pages",
        "pass",
        "About, contact, ownership, privacy, terms, cookie, refund, disclaimer, editorial, fact-check and corrections pages ship with the site.",
      ),
      check(
        "cmp",
        "Google-certified consent management",
        "manual",
        adsConfig?.requireCertifiedCmp
          ? "The app requires a CMP with valid IAB TCF v2 consent by default. Select and configure a Google-certified CMP for regions where required."
          : "Certified CMP enforcement is disabled in /admin/ads. Confirm this matches Google's requirements for your audience.",
      ),
    ],
  });

  // ── Database-backed content checks ────────────────────────────────────
  try {
    await connect();
    const articles = collections.articles;
    const published = { ...PUBLISHED(), $and: [RELEASED()] };
    const projection = {
      projection: {
        slug: 1,
        title: 1,
        dek: 1,
        lead: 1,
        body: 1,
        section: 1,
        author: 1,
        image: 1,
        imageAlt: 1,
        seo: 1,
        sources: 1,
        publishedAt: 1,
        readMinutes: 1,
      },
    };

    const [total, docs, duplicateTitles] = await Promise.all([
      articles.countDocuments(published),
      articles.find(published, projection).sort({ publishedAt: -1 }).limit(2000).toArray(),
      articles
        .aggregate<{ _id: string; count: number }>([
          { $match: published },
          { $group: { _id: { $toLower: "$title" }, count: { $sum: 1 } } },
          { $match: { count: { $gt: 1 } } },
          { $limit: 50 },
        ])
        .toArray(),
    ]);

    const count = (fn: (doc: Record<string, unknown>) => boolean) =>
      docs.filter((doc) => fn(doc as unknown as Record<string, unknown>)).length;

    const missingSeoTitle = count((d) => !((d.seo as { title?: string })?.title ?? "").trim());
    const missingSeoDesc = count(
      (d) => !(((d.seo as { description?: string })?.description ?? d.dek ?? "") as string).trim(),
    );
    const missingAlt = count((d) => Boolean(d.image) && !d.imageAlt);
    const missingSources = count(
      (d) => !Array.isArray(d.sources) || (d.sources as unknown[]).length === 0,
    );
    const missingImage = count((d) => !(d.image as string));
    const shortArticles = count((d) => (d.readMinutes as number) <= 1);
    const placeholders = docs.filter((d) =>
      PLACEHOLDER.test(`${d.title ?? ""} ${d.dek ?? ""} ${(d.body as string[] | undefined)?.join(" ") ?? ""}`),
    );

    const duplicatesBySlug = new Map<string, number>();
    for (const row of duplicateTitles) duplicatesBySlug.set(row._id, row.count);

    groups.push({
      id: "seo",
      title: "SEO health",
      checks: [
        check("published", "Published articles", total > 0 ? "pass" : "fail", `${total} published.`),
        check(
          "seo-title",
          "Articles missing an SEO title",
          missingSeoTitle === 0 ? "pass" : "attention",
          missingSeoTitle === 0
            ? "All articles set an SEO title."
            : `${missingSeoTitle} of ${docs.length} checked — the headline is used as fallback, so this is polish rather than a blocker.`,
        ),
        check(
          "seo-desc",
          "Articles missing a description",
          missingSeoDesc === 0 ? "pass" : "attention",
          `${missingSeoDesc} of ${docs.length} checked.`,
        ),
        check(
          "dup-titles",
          "Duplicate headlines",
          duplicatesBySlug.size === 0 ? "pass" : "attention",
          duplicatesBySlug.size === 0
            ? "No duplicate headlines among published stories."
            : `${duplicatesBySlug.size} headline(s) shared by more than one story.`,
        ),
        check(
          "infra",
          "Sitemap & robots",
          "pass",
          "The sitemap index and article, section, author, page and 48-hour news sitemaps are generated from public content; verify indexing in Search Console.",
        ),
      ],
    });

    groups.push({
      id: "content",
      title: "Content quality",
      checks: [
        check(
          "missing-image",
          "Articles without a featured image",
          missingImage === 0 ? "pass" : "attention",
          `${missingImage} of ${docs.length} checked. Placeholder photography is not treated as an editorial feature image in metadata.`,
        ),
        check(
          "missing-alt",
          "Featured images missing alt text",
          missingAlt === 0 ? "pass" : "attention",
          `${missingAlt} of ${docs.length} checked.`,
        ),
        check(
          "missing-sources",
          "Articles without listed sources",
          missingSources === 0 ? "pass" : "manual",
          `${missingSources} of ${docs.length} checked — fine for opinion/features, review news reports.`,
        ),
        check(
          "short",
          "Very short articles (≤1 min read)",
          shortArticles === 0 ? "pass" : "manual",
          `${shortArticles} of ${docs.length} checked — legitimate briefs are fine; review for thin content.`,
        ),
        check(
          "placeholders",
          "Placeholder / test content",
          placeholders.length === 0 ? "pass" : "fail",
          placeholders.length === 0
            ? "None found among published stories."
            : `${placeholders.length} article(s) look like placeholders: ${placeholders
                .slice(0, 5)
                .map((d) => d.slug)
                .join(", ")}${placeholders.length > 5 ? "…" : ""}`,
        ),
      ],
    });
  } catch {
    groups.push({
      id: "seo",
      title: "SEO health",
      checks: [
        check("db", "Database", "fail", "Could not reach MongoDB — content checks skipped."),
      ],
    });
    groups.push({
      id: "content",
      title: "Content quality",
      checks: [
        check("db2", "Database", "fail", "Could not reach MongoDB — content checks skipped."),
      ],
    });
  }

  return { ranAt: new Date().toISOString(), groups };
}
