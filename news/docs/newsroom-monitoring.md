# Newsroom monitoring

The Discovery Centre extends the existing Express discovery API and MongoDB
collections. It does not start a separate worker or send public breaking-news
notifications.

## Database initialization

On the next Express server start, `connect()` creates the indexes for the
`storyClusters` and `newsroomNotificationPrefs` collections and a deduplication
index for newsroom notifications. No existing source or discovered-story
documents are removed or rewritten by startup. The discovery cron incrementally
clusters up to 50 existing unclustered discoveries per run; new feed imports are
clustered as they arrive.

The new collections are:

- `storyClusters` — grouped coverage and editorial state.
- `newsroomSettings` — radar, trend, scoring, similarity and alert settings.
- `newsroomNotificationPrefs` — per-editor alert opt-out and cooldown state.

## Environment

Use the existing application variables; no paid API or new provider key is
required.

- Express: `MONGODB_URI`, optional `MONGODB_DB`, and
  `DISCOVERY_INTERNAL_SECRET` (or the existing `PUSH_INTERNAL_SECRET` fallback).
- Next.js: `DISCOVERY_API_URL` should point to the Express API when it is not
  served from the same origin; set the same discovery internal secret.
- Next.js image hosting: set `CLOUDINARY_URL` on the frontend server to the
  Cloudinary connection URL, or set `CLOUDINARY_CLOUD_NAME`,
  `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. Keep these server-only
  variables out of `NEXT_PUBLIC_*`.
- Next.js cron route: configure `CRON_SECRET`. The route returns `503` if it is
  missing and requires `Authorization: Bearer <CRON_SECRET>` for every call.
- Optional image-search providers are configured on the Express service:
  `UNSPLASH_ACCESS_KEY` and `PIXABAY_API_KEY` (or `PEXELS_API_KEY`). Do not put
  these provider keys in client-side environment variables.
- AI drafts continue to use the existing OpenRouter configuration and free
  model policy.

## Hostinger cron

In Hostinger hPanel, create one cron job that runs every five minutes. It calls
the existing Next.js endpoint; the endpoint takes a MongoDB distributed lock
and asks Express to fetch only due sources. Express fetches at most eight due
sources per run with bounded concurrency, so another cron tick can handle a
larger due backlog. No long-running worker or extra background process is
needed.

```sh
curl --fail --silent --show-error --max-time 55 \
  -H "Authorization: Bearer $CRON_SECRET" \
  "https://YOUR_NEWS_DOMAIN/api/cron/discovery"
```

Configure `CRON_SECRET` in the deployment environment available to the cron
command. Do not put the secret in a public URL or commit it. The cron command
may run more often than an individual source interval; source records are due
after 5, 10, 15, 30 or 60 minutes and early cron calls do not refetch them.
The existing Vercel schedule can remain in place when that deployment is used;
the shared endpoint and Mongo lock prevent overlapping runs.

## Admin configuration

Admins can adjust thresholds, weighting, clustering similarity and feature
switches under **Admin → Newsroom settings**. Source credibility and official
announcement status, desk mapping, and synchronization interval are edited on
the existing Source Management page. Older source interval values remain
stored until an admin edits the source and selects one of the supported
intervals.

Priority scores are triage signals only. An authorized editor must explicitly
confirm breaking coverage; verification status is stored separately, and
publication continues through the existing draft and approval workflow.
Trending data is derived only from imported RSS coverage and is not represented
as public search-trend data.
