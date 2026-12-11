# AdSense & SEO readiness — implementation report

Date: 7 December 2026
Scope: Good Morning Indian Lite (Next.js 16.4.6 / React 19.3 / MongoDB / Express push service / Hostinger)

---

## Current advertisement-management implementation

- The original two environment-only ad slots have been replaced by an admin-managed system at
  `/admin/ads`, persisted in the existing MongoDB `settings` collection (`_id: "advertisements"`).
- Real serving requires production mode, `NEXT_PUBLIC_ADSENSE_ENABLED=true`, the admin global
  switch, a real publisher ID, a configured slot, test mode off, an eligible Free/anonymous user,
  and the required consent.
- Local development uses non-clickable mock placements. Premium and Premium Plus stay ad-free.
- AdSense script loading is placement-driven and deduplicated. A supported TCF v2 CMP is required
  by default; the exact certified CMP must still be selected and configured by the site owner.
- The publisher ID independently drives the `google-adsense-account` verification meta tag and
  `/ads.txt`. Article ads are inserted only between safe paragraphs at render time; stored TipTap
  content is unchanged.
- See `ADSENSE_MANUAL_CHECKLIST.md` for account setup and the production rollout sequence.

## 1. Original audit findings (third-party checker)

- Automated approval estimate: **59%**; interactive readiness: **28%**
- SEO & site structure: 18/30
- Content quality & compliance: 4/30
- Technical performance: 5/20
- UX & engagement: 1/20
- Reported critical issue: **missing Privacy Policy**

## 2. Findings confirmed in the actual codebase

- **No legal pages existed** — no privacy policy, terms, about, contact, or any policy routes. Confirmed; this was the single biggest gap.
- **Footer claimed "All stories on this demo site are fictional"** (`src/components/Footer.tsx`). On a real publication this is a content-compliance red flag. **Not rewritten** — needs owner confirmation that production content is real (see section 15).
- **`SITE_URL` was not configured** — canonicals, sitemap and `metadataBase` would have resolved to `http://localhost:3000` in production. Confirmed as the largest SEO defect.
- **Transient failures rendered 404s** — `getArticle` in `src/lib/api.ts` routed every error (including MongoDB outages) through `notFound()`. A reachable article could serve a 404 page during a DB blip — matching the reported "intermittent 404" symptom.
- **No robots.txt, no ads.txt, sitemap lacked articles/authors/policies**, no Google News sitemap.
- **AdSense loader was hardcoded** in `layout.tsx` (`ca-pub-4820958076016822`), loading unconditionally on every page including dev and admin.
- **No consent mechanism** — required before personalised ads or analytics in regulated regions.
- **Featured images rendered `alt=""`** and the article editor had no alt-text field.
- **No security headers** in `next.config.ts`.

## 3. Findings that were inaccurate or already resolved

- Article pages were already semantic (`article/header/figure/figcaption/time`), server-rendered, with bylines, related stories, sources, tags, breadcrumbs, save/share — content structure is genuinely good.
- Author pages already had canonical URLs and Person JSON-LD.
- Section/subsection pages already had canonicals and OG tags (now absolute).
- MongoDB indexes already existed (slug uniques, text search, TTL sessions).
- A skip-to-content link already existed.
- The push-notification and newsletter infrastructure (Brevo, VAPID) is real and functional — the contact form reuses it for actual delivery.

## 4. Changes implemented

### Legal & trust (Phase 1)

New public pages, all server-rendered, unique metadata, footer-linked, in sitemap:

- `/privacy-policy` — 18 sections reflecting the real data model (accounts, Google OAuth, profiles, reading activity, newsletters via Brevo, push subscriptions, Cashfree payments, cookies, retention, sharing, rights, deletion, children, security).
- `/terms-and-conditions` — usage, accounts, IP, submissions, acceptable use, Cashfree autopay subscriptions, liability, suspension.
- `/about-us` — mission, live desk list, editorial values, newsroom directory link; ownership phrased without invented detail.
- `/contact-us` — real working form: server-side validation, honeypot, rate limits (5/hr per IP, 3/hr per email), DB persistence (`contactMessages` collection, 90-day TTL), actual delivery via Brevo (`sendContactInboxEmail`, Reply-To set to sender). Honest failure reporting — never claims success when delivery fails.
- `/disclaimer`, `/editorial-policy`, `/corrections-policy`, `/fact-checking-policy`, `/cookie-policy` (lists the actual cookies/storage used), `/refund-policy` (matches real Cashfree mandate flow), `/sitemap` (HTML, grouped links + recent stories).

Shared layout: `src/components/LegalPage.tsx` + `.legal-*` CSS; footer gained a "Policies" column and a "Cookie preferences" control.

### Technical SEO (Phase 2)

- `src/lib/seo.ts` — central `SITE_URL`-driven config: `siteUrl()`, `canonical()`, `pageMeta()`, `publisherJsonLd()`, `POLICY_PAGES`, safe `jsonLdScript()`.
- `src/app/robots.ts` — disallows admin/api/account/internal routes, allows everything public, references both sitemaps.
- `src/app/sitemap.ts` — static routes + desks + subdesks + up to 2 000 published articles (real `updatedAt`) + authors + policy pages.
- `src/app/news-sitemap.xml/route.ts` — Google News sitemap, last-48h published stories, 1000-URL cap.
- Metadata: article `generateMetadata` now emits canonical, OG article type, published/modified times, section, tags, image; desk/subdesk canonicals made absolute; newsletters/archive/markets/author-index gained descriptions + canonicals; `/search` is `noindex,follow`; homepage has explicit metadata.
- Structured data: Organization + WebSite on the homepage; NewsArticle + BreadcrumbList on articles; CollectionPage + BreadcrumbList on desks and subdesks; Person already existed on authors. All serialised with `<`-escaping.

### Content quality (Phase 3)

- `imageAlt` field added end-to-end: `StoredArticle`, `Article`, `EditableArticle`, `ArticleInput`, `prepareArticle`, insert/update (with `$unset` on clear), `present()`, editor "Featured image" panel input, and `ArticleImage` rendering (story cover falls back to headline when no alt stored).
- Footer disclaimer flagged, not rewritten (owner decision).
- Content-audit capability lives in the new admin dashboard (duplicate headlines, placeholders, missing sources/alt/images, short articles).

### Performance (Phase 4)

- Fonts already use `next/font` (5 families, latin subset) — kept.
- Ad slots reserve `min-height` and only render when configured + consented, so ads can't cause CLS.
- No Lighthouse run was possible in this environment — **no performance numbers are fabricated**; measure post-deploy.

### Reliability (Phase 5)

- `getArticle` now propagates backend errors → proper error state instead of a false 404 (fixes the intermittent-404 mechanism where it was caused by transient Mongo failures; Hostinger/proxy-level 404s can't be diagnosed from the repo — see checklist).
- New `error.tsx` boundary ("Try again" + home link).
- `not-found.tsx` upgraded: search link, home link, desk navigation.
- `scripts/site-audit.mjs` — bounded-concurrency crawler: status codes, missing titles/descriptions/canonicals, localhost canonicals, noindex, missing img alt, missing JSON-LD, duplicate titles, optional external link checks.

### Security & privacy (Phase 6)

- `next.config.ts` headers: `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` (no preload), plus a CSP **report-only** by default — allow-lists Google sign-in, Cashfree, AdSense, GA; set `CSP_ENFORCE=true` after reviewing reports.
- `CookieConsent` banner: accept all / reject non-essential / granular preferences (necessary always-on, analytics, ads); persists to localStorage + `gmi_consent` cookie; footer "Cookie preferences" reopens it. Analytics and ad loaders are gated on these choices.

### Analytics & indexing (Phase 7)

- `Analytics.tsx` — GA4 loads only when `NEXT_PUBLIC_GA_MEASUREMENT_ID` is set **and** analytics consent was given; `anonymize_ip` on.
- Search Console: domain verification is manual (see checklist); sitemaps are ready to submit.

### AdSense readiness (Phase 8)

- `/admin/ads` configures the global switch, actual publisher ID, test mode, subscription policy,
  six placement slot IDs and device visibility. The settings are stored in MongoDB.
- `/api/ads/config` exposes only safe publisher/placement settings; `/api/admin/ads` is
  administrator-protected.
- The reusable slot renderer reserves space, labels units “Advertisements”, supports responsive
  visibility and prevents duplicate script/slot initialization. It never refreshes ads.
- Homepage leaderboard/in-feed, desk/category, safe article-body boundaries, desktop article
  sidebar and related-stories placements are wired at render time.
- The AdSense verification meta tag and `/ads.txt` use the configured publisher ID independently
  of ad serving. Both remain absent when no valid real publisher ID is configured.
- The app supports IAB TCF v2 signals and Google Consent Mode. Choose a Google-certified CMP for
  regions where Google requires one; the built-in cookie preferences alone are not certified.
- See `ADSENSE_MANUAL_CHECKLIST.md` for exact account, environment and rollout steps.

### UX & accessibility (Phase 9)

- Newspaper identity preserved (no redesign). New UI uses existing tokens/patterns.
- Article cover images get meaningful alt; editor exposes the field.
- 404 page offers search + desk navigation; error boundary added.

### Admin readiness (Phase 10)

- `/admin/site-health` (admin-gated, noindex) — measured checks only: SITE_URL validity, AdSense client/ads.txt, GA, contact inbox, Brevo key, CSP mode, CMP note, published counts, missing SEO fields, duplicate headlines, missing images/alt/sources, short & placeholder articles, DB reachability. Statuses: Passed / Needs attention / Failed / Manual review. Linked from `/admin`.
- `src/lib/siteHealth.ts` holds the audit logic.

## 5. Files created

```
src/lib/seo.ts                          src/lib/siteHealth.ts
src/components/JsonLd.tsx               src/components/LegalPage.tsx
src/components/ContactForm.tsx          src/components/CookieConsent.tsx
src/components/CookiePrefsLink.tsx      src/components/AdsenseScript.tsx
src/components/AdSlot.tsx               src/components/Analytics.tsx
src/app/robots.ts                       src/app/sitemap.ts (replaced/expanded)
src/app/news-sitemap.xml/route.ts       src/app/ads.txt/route.ts
src/app/error.tsx                       src/app/sitemap/page.tsx
src/app/{privacy-policy,terms-and-conditions,about-us,contact-us,disclaimer,
         editorial-policy,corrections-policy,fact-checking-policy,
         cookie-policy,refund-policy}/page.tsx
src/app/admin/site-health/page.tsx
scripts/site-audit.mjs
```

## 6. Files modified

```
src/app/layout.tsx            — env-gated ads/analytics, consent banner, siteUrl() metadataBase
src/app/page.tsx              — homepage metadata + Organization/WebSite JSON-LD + ad slot
src/app/article/[slug]/page.tsx — full OG/article metadata, NewsArticle + Breadcrumb JSON-LD, cover alt
src/app/[section]/page.tsx    — absolute canonical + CollectionPage/Breadcrumb JSON-LD
src/app/[section]/[subsection]/page.tsx — absolute canonical
src/components/SubsectionPage.tsx — CollectionPage/Breadcrumb JSON-LD
src/app/{archive,markets,newsletters,author}/page.tsx — descriptions + canonicals
src/app/search/page.tsx       — noindex
src/app/not-found.tsx         — useful navigation
src/components/Footer.tsx     — Policies column + cookie preferences
src/components/ArticleCard.tsx — imageAlt support
src/components/ArticleForm.tsx — alt-text field (+ draft snapshot)
src/components/ScrollToArticleStart.tsx — earlier breadcrumb fix (previous task)
src/components/profile/actions.tsx — earlier portal fix (previous task)
src/app/globals.css           — legal/contact/consent/ad/health/404 styles; footer grid; line-clamp fixes
src/lib/api.ts                — getArticle propagates errors; imageAlt on Article/EditableArticle
src/lib/queries.ts            — imageAlt pipeline (StoredArticle/Input/Fields/present/editable)
src/lib/email.ts              — replyTo support + sendContactInboxEmail
src/lib/db.ts                 — ContactMessageDoc + collection + indexes
src/app/actions.ts            — submitContactMessage action
src/app/admin/page.tsx        — Site health link
next.config.ts                — security headers
```

## 7. Database changes

- New collection `contactMessages` (`ContactMessageDoc`): name/email/category/subject/message/ip/delivery/createdAt.
- New indexes: `{email, createdAt}`, `{ip, createdAt}`, TTL `{createdAt}` 90 days.
- Articles: new optional `imageAlt` field — no migration needed (absent = decorative fallback).

## 8. Required environment variables

| Variable | Purpose | Required |
|---|---|---|
| `SITE_URL` | `https://goodmorningindian.com` — canonicals, sitemaps, OG, JSON-LD | **Yes — currently unset** |
| `CONTACT_INBOX_EMAIL` | Where contact-form messages are emailed | Recommended |
| `NEXT_PUBLIC_ADSENSE_ENABLED` | Production serving safety switch; defaults to `false` | After approval |
| `NEXT_PUBLIC_ADSENSE_CLIENT_ID` | Actual `ca-pub-…` ID; may also be set in `/admin/ads` | When approved |
| `NEXT_PUBLIC_ADSENSE_TEST_MODE` | Defaults to `true`; local development renders mocks | Yes |
| Admin `/admin/ads` | Placement slot IDs, visibility, serving and CMP settings | When approved |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | GA4 id (consent-gated) | Optional |
| `CSP_ENFORCE` | `true` switches CSP from report-only to enforced | After review |
| `BREVO_API_KEY` (existing) | Contact-form delivery + newsletters | Existing |

## 9. SEO improvements summary

Canonicals everywhere and absolute; sitemap covers real content; News sitemap for Google News; robots tuned; JSON-LD on home/article/desk/subdesk/author; noindex on search; per-page OG/Twitter; transient-error 404s eliminated.

## 10. Performance measurements

**Not measured** — no Lighthouse tooling run in this environment. Baseline + post-deploy numbers are a manual task (see checklist). No metrics are invented here.

## 11. Broken links fixed

None were found statically; `scripts/site-audit.mjs` exists to crawl the live site. The known class of "broken" pages — transient-DB-failure 404s — is fixed at the source.

## 12. Legal pages implemented

All eleven listed in section 4, plus HTML sitemap. None contain invented company details; owner-confirm items are listed in the checklist.

## 13. Tests

- `tsc --noEmit` on project code: **pass** (see caveat below)
- `eslint`: **0 errors** (9 pre-existing warnings untouched)
- `node --test tests/`: **13/13 pass**
- `next build`: **blocked** — untracked work-in-progress files (`src/lib/reviewService.ts`, `review.ts`, `reviewNotify.ts` plus matching edits in `queries.ts`, `auth.ts`, deleted `ScrollReveal.tsx`) from a concurrent editorial-review-workflow change do not type-check (`never`-typed fields, `doc._id` on `StoredArticle`). **None of the build errors touch files created or modified by this work.** Once that workflow lands, the build should be re-run before deploy.
- Route smoke test on dev server: all 15 new/updated routes → HTTP 200.

## 14. Remaining manual editorial tasks

- Decide whether the footer "fictional stories" line should change (only when content is genuinely real).
- Write meaningful `imageAlt` on existing articles (dashboard lists which lack it).
- Review articles flagged by `/admin/site-health` (duplicates, thin, placeholder, unsourced).
- Run `node scripts/site-audit.mjs https://goodmorningindian.com --external` post-deploy.

## 15. Required owner information

- Legal entity / publisher name and jurisdiction (About + Terms currently phrase around it).
- Contact inbox address for `CONTACT_INBOX_EMAIL`.
- Real AdSense publisher id + slot ids.
- Refund stance — the policy is deliberately conservative; adjust to actual policy.
- Confirmation that market "sample" data wording is acceptable, or wire real market data.
- Editorial review-workflow files currently uncommitted (see §13) — finish or exclude before deploying.

## 16. Hostinger deployment steps

1. Set `SITE_URL=https://goodmorningindian.com` (and other env vars above) in the Hostinger environment.
2. Ensure HTTP→HTTPS and apex→preferred-host redirects at the Hostinger/reverse-proxy level (not configurable from the repo).
3. `npm run build` (after the concurrent review-workflow work is completed) and restart the process — the previously observed stale `next start` on :3000 was serving a pre-build bundle.
4. Investigate the Hostinger proxy for the reported intermittent 404s — with the in-app cause fixed, remaining occurrences would point at the proxy layer.
5. Set `CSP_ENFORCE=true` after a soak period watching report-only CSP output.

## 17. Google Search Console steps

1. Verify `goodmorningindian.com` (DNS TXT recommended).
2. Submit `https://goodmorningindian.com/sitemap.xml` and `/news-sitemap.xml`.
3. URL-inspect the homepage and a few `/article/…` URLs; request indexing.
4. Monitor Coverage, Enhancements (breadcrumbs/articles), and Core Web Vitals.

## 18. AdSense application checklist

- [ ] All policy pages live on production (they now exist — deploy them).
- [ ] `SITE_URL` set; canonicals resolve to the production domain.
- [ ] Sitemap + news sitemap submitted and processed.
- [ ] Real, original articles published; demo/fictional disclaimer resolved.
- [ ] Apply for AdSense; configure the real publisher and slot IDs in `/admin/ads`.
- [ ] Verify `https://goodmorningindian.com/ads.txt` serves the `google.com, pub-…, DIRECT` line.
- [ ] Decide EEA/UK consent strategy — certified CMP if required by Google.
- [ ] After approval: enable production serving and turn test mode off; verify mobile/desktop CLS.

**No AdSense approval is guaranteed; the third-party checker score was not re-run and no improvement is claimed.**
