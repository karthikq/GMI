# AdSense setup and deployment checklist

Real ad requests are disabled by default. Local development renders non-clickable
mock placements only; this application does not track or simulate clicks.

## Account and publisher setup

- [ ] Apply for AdSense with the real production domain and complete Google's site review.
- [ ] Copy the account's actual `ca-pub-…` publisher ID; do not generate or guess one.
- [ ] Create ad units in AdSense and note the numeric slot ID for each placement.
- [ ] Choose a Google-certified CMP for EEA/UK/Switzerland traffic where Google requires one.
- [ ] Confirm the CMP exposes IAB TCF v2 `__tcfapi` consent and Google's consent signals.

## Environment and admin settings

- [ ] Set `NEXT_PUBLIC_ADSENSE_ENABLED=false` initially.
- [ ] Set `NEXT_PUBLIC_ADSENSE_CLIENT_ID` to the actual `ca-pub-…` ID.
- [ ] Keep `NEXT_PUBLIC_ADSENSE_TEST_MODE=true` while validating the site.
- [ ] In `/admin/ads`, enable only after approval; configure the publisher ID, placement slot
      IDs, visibility, free/anonymous policy and CMP requirement; keep test mode on for previews.
- [ ] Verify `<meta name="google-adsense-account" content="ca-pub-…">` appears in the page head.
- [ ] Verify `/ads.txt` contains `google.com, pub-…, DIRECT, f08c47fec0942fa0`.
- [ ] Only after approval and CMP validation: set `NEXT_PUBLIC_ADSENSE_ENABLED=true`, turn test
      mode off in `/admin/ads`, then rebuild/restart the Hostinger app.

## Before launch

- [ ] Keep placements off admin, authentication, checkout, error, empty-content and private pages.
- [ ] Confirm rejecting optional cookies prevents AdSense requests.
- [ ] Confirm valid TCF consent is required where configured; test consent withdrawal.
- [ ] Test anonymous, Free, Premium and Premium Plus accounts; only anonymous/Free may see ads.
- [ ] Test mobile/desktop visibility, client-side navigation, blocked scripts and populated slots.
- [ ] Confirm a script failure leaves the page functional and does not create repeat requests.
- [ ] Confirm article ads are rendered only between safe paragraphs; TipTap content stays unchanged.
- [ ] Rebuild and restart using the existing Hostinger deployment configuration.
- [ ] Never click production ads to test them; use the local mock previews.
