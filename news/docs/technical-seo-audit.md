# Technical SEO audit and implementation

## Summary

The frontend now shares canonical, Open Graph, Twitter, and robots metadata
through `pageMeta`; renders topic and author landing pages with crawlable links;
and serves a dynamic sitemap index with separate article, section, author, page,
and Google News sitemaps. Published article and profile structured data uses
stored content and explicitly public author details. The article editor now
shows an actionable readiness checklist and a search-result preview.

This is a code-level audit. Production Core Web Vitals, intermittent 404s,
Hostinger response failures, and live structured-data results were not
measured because production telemetry and database access were not part of
this validation.

## Findings and changes

### Fixed in code

- Metadata for the homepage, articles, sections, subsections, discovery
  listings, series, authors, topics, and key public landing pages now shares
  canonical and social-card handling. Paginated listing pages use page-specific
  canonical URLs.
- Article metadata and `NewsArticle` JSON-LD do not advertise the generated
  placeholder image as an editorial feature image. Rendered article captions
  and credits use stored values rather than fabricated fallback text.
- Public author lookup is limited to editorial accounts; public profile email
  and JSON-LD use only an explicitly configured public email address. A
  backend lookup failure is no longer converted into a misleading 404.
- Author pages emit `ProfilePage`, `Person`, and `BreadcrumbList` JSON-LD and
  expose a visible breadcrumb.
- Added server-rendered topic listings with pagination and article links.
- News sitemap selection now requires a published and released article within
  the preceding 48 hours and retains the 1,000-entry News sitemap limit.
- Article sitemap entries are split into chunks of 45,000 URLs. The sitemap
  index and its child sitemaps are generated from live database content on
  request, so publish, update, and unpublish changes are reflected without a
  separate invalidation job.
- Sitemap XML and JSON-LD serialization escape content safely. Sitemap queries
  project only the fields they need.
- `robots.txt` advertises each sitemap and no longer blocks pages that need to
  expose `noindex`. Sign-in, profile, following, notification, checkout,
  internal search, and newsroom utilities are marked `noindex`.
- Added the ownership disclosure page and linked it from the footer and
  human-readable sitemap.
- The article editor checklist covers title, description, slug, image, alt
  text, caption/credit, byline, sources, internal links, canonical path, and
  structured-data readiness. It offers suggestions without an arbitrary SEO
  score or keyword-density target.
- The homepage lead image reserves intrinsic dimensions and is eager with high
  fetch priority. Above-the-fold homepage blocks do not wait for scroll-reveal
  or stagger animations.
- Updated the site-health report to use public-release filters and accurately
  describe the sitemap and placeholder-image behavior.
- Fixed the frontend test command to discover only `tests/*.test.mjs`; made a
  TypeScript import explicit so the Node type-stripping runner can execute the
  affected tests.

### Existing behavior retained

- Article publication, premium/paywall access, authentication, subscriptions,
  and editorial approval flows were not redesigned.
- Existing server-rendered article content and crawlable pagination anchors
  remain in place.
- Regional-language UI translations do not have stable, reviewed,
  language-specific article URLs. No `hreflang` or indexable translation routes
  were added for incomplete translations.
- The Indexing API is not used for ordinary news articles.

## Sitemap URLs

With `SITE_URL=https://goodmorningindian.com`, the endpoints are:

- `https://goodmorningindian.com/sitemap.xml` — sitemap index
- `https://goodmorningindian.com/news-sitemap.xml` — articles from the last 48
  hours
- `https://goodmorningindian.com/articles-sitemap.xml` — article sitemap index
- `https://goodmorningindian.com/articles-sitemap/1.xml` — first article chunk;
  later chunks use incrementing numbers
- `https://goodmorningindian.com/sections-sitemap.xml`
- `https://goodmorningindian.com/authors-sitemap.xml`
- `https://goodmorningindian.com/pages-sitemap.xml`

The sitemap index is also listed in `robots.txt`.

## Structured data

- Homepage: `NewsMediaOrganization` and `WebSite`.
- Articles: article-type schema, factual published/modified dates, section,
  author credits, publisher, real feature image when present, breadcrumb, and
  paywall markup for non-public access levels.
- Authors: `ProfilePage`, `Person`, and breadcrumb.
- Topic and series listings: collection page and breadcrumb.
- Supported YouTube, Vimeo, and Dailymotion embeds: `VideoObject`.
- JSON-LD output escapes `<` before insertion into a script element.

Helper behavior is covered by SEO unit tests and the application compiles with
the production build. A live Schema.org/Rich Results validation against
production pages remains a manual action.

## Performance and monitoring

Image dimensions, above-the-fold image priority, and homepage reveal behavior
were improved. Next/font self-hosting and existing image/server-rendering
patterns were retained. No production LCP, INP, or CLS measurements were
available, so the 2.5 s / 200 ms / 0.1 targets are **not certified** by this
change. No database-index or Hostinger cache changes were made without query
plans and production measurements.

Intermittent production 404s and server response failures require Hostinger
access/error logs and request traces; they cannot be diagnosed from this
repository alone.

## Google Search Console setup

1. Set `SITE_URL` in the frontend production environment to the canonical
   HTTPS origin, without a trailing path.
2. Verify the matching Search Console property, then set
   `GOOGLE_SITE_VERIFICATION` to the verification token value. The root
   metadata emits Google's verification meta tag when this variable is set.
3. Deploy and confirm that `/robots.txt` lists the sitemap index.
4. Submit `/sitemap.xml` in Search Console. Inspect `/news-sitemap.xml`
   separately for recent eligible coverage.
5. Use URL Inspection on representative free, premium, updated, and author
   pages. Validate their rendered JSON-LD with Google's Rich Results Test and
   Schema.org Validator.
6. Monitor Page indexing, Core Web Vitals, crawl stats, and server logs after
   deployment. Do not use the Indexing API for ordinary news articles.

## Remaining manual actions

- Confirm the production `SITE_URL` and configure the Search Console token.
- Check editorial images and legacy stories for genuine high-resolution media,
  accurate alt text, captions, and credits; the editor checklist is advisory
  and does not block publication.
- Measure field Core Web Vitals and investigate production 404/5xx events using
  Hostinger and application logs.
- Validate live article, paywall, profile, and video JSON-LD with Google's
  validators and review any reported warnings.
- Add language-specific canonicals and `hreflang` only after complete,
  reviewed translations have stable URLs.

## Validation performed

- `npm test` — 153 tests passed.
- `npm run lint` — passed with 14 existing warnings and no errors.
- `npx tsc --noEmit` — passed.
- `npm run build` — passed, including Next.js route/type validation.
