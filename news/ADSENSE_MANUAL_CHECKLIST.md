# AdSense readiness — manual checklist

Everything below requires a human, credentials, or a live production deployment.
Nothing here is claimed as done.

## Owner information to supply

- [ ] Legal publisher name and jurisdiction (About Us + Terms are written around its absence)
- [ ] Real contact inbox address → set `CONTACT_INBOX_EMAIL`
- [ ] Confirm the footer "All stories on this demo site are fictional" — replace with an accurate statement only if production articles are real
- [ ] Confirm refund stance in `/refund-policy` matches actual policy
- [ ] AdSense publisher id (`ca-pub-…`) and ad-slot ids when the account exists

## Deployment (Hostinger)

- [ ] Set `SITE_URL=https://goodmorningindian.com`
- [ ] Set `CONTACT_INBOX_EMAIL`, optionally `NEXT_PUBLIC_GA_MEASUREMENT_ID`
- [ ] Finish or remove the uncommitted editorial-review WIP (`src/lib/review*.ts`, related `queries.ts`/`auth.ts` changes) — `next build` fails on it today
- [ ] `npm run build`, restart the server (a stale `next start` was serving an old bundle on :3000)
- [ ] Configure HTTP→HTTPS and hostname canonicalisation at the proxy
- [ ] Investigate Hostinger-level causes of the reported intermittent 404s (the app-level cause — DB errors rendered as 404 — is fixed)
- [ ] Watch CSP report-only output, then set `CSP_ENFORCE=true`

## Content

- [ ] Add alt text to existing featured images (see `/admin/site-health` for the list)
- [ ] Review flagged articles: duplicates, thin content, placeholders, missing sources
- [ ] Publish a base of real, original stories before applying to AdSense

## Verification (post-deploy)

- [ ] `node scripts/site-audit.mjs https://goodmorningindian.com --external`
- [ ] Lighthouse mobile + desktop on: `/`, one article, one desk, `/author`, `/newsletters` — record LCP/CLS/INP, TBT, Speed Index
- [ ] Rich Results Test on a few `/article/…` URLs (NewsArticle + Breadcrumb)
- [ ] Submit `/privacy-policy` form → confirm email arrives and record lands in `contactMessages`
- [ ] Verify consent banner: reject → no GA/ads requests; accept → they load
- [ ] Check both light and dark modes on the new pages

## Google

- [ ] Search Console: verify domain, submit `sitemap.xml` + `news-sitemap.xml`, inspect key URLs
- [ ] AdSense application; then set `ADSENSE_PUBLISHER_ID`/`NEXT_PUBLIC_ADSENSE_CLIENT`, confirm `/ads.txt` serves `google.com, pub-…, DIRECT, f08c47fec0942fa0`
- [ ] EEA/UK traffic: decide whether a Google-certified CMP (IAB TCF) is required — the built-in banner may not satisfy Google's publisher consent rules in those regions
- [ ] After approval: create ad units → set `NEXT_PUBLIC_ADSENSE_SLOT_HOME` / `NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE`
