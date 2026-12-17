# Web Stories

Web Stories are stored in MongoDB's `webStories` collection and served as standalone AMP4STORY documents. The Next.js app creates the collection indexes on its normal database initialization; no separate migration or paid service is needed.

## Routes

- `/admin/web-stories` — newsroom dashboard and editorial queue.
- `/admin/web-stories/new` and `/admin/web-stories/[id]` — visual story editor.
- `/web-stories` — public story index.
- `/web-stories/[slug]` — standalone AMP document (published stories only).
- `/web-stories-sitemap.xml` — published story sitemap, included in `/sitemap.xml`.
- `/api/web-stories/*` — authenticated newsroom CRUD, generation, validation and workflow actions.
- `/api/web-stories/analytics` — AMP-compatible event collection endpoint.

## Permissions and publishing

Journalists can create, edit their own drafts, and submit or resubmit them. Editors and administrators review, approve, reject with comments, publish, unpublish and republish. AMP validation is performed during publishing; a validation error or unavailable validator blocks publication. Preview documents require an authenticated newsroom user and are private/noindex.

The public analytics record view, slide, completion, related-story click, aggregate average slides viewed and completion rate, and coarse traffic-source categories. Advertising is intentionally not enabled; do not enable AMP story ads until the administrator has verified AdSense eligibility and configuration.

## Runtime configuration and deployment

The story feature reuses `MONGODB_URI`, `SITE_URL`, `NEWS_API_URL` (or `DISCOVERY_API_URL`), `DISCOVERY_INTERNAL_SECRET` (or `PUSH_INTERNAL_SECRET`), and the OpenRouter settings. No new secret is required.

Article generation is enabled with `AI_ARTICLE_GENERATION_ENABLED=true`, `AI_PROVIDER=openrouter`, `AI_FREE_MODELS_ONLY=true`, and `OPENROUTER_API_KEY`. `OPENROUTER_MODEL` selects the primary free model; optional comma-separated `OPENROUTER_FALLBACK_MODELS` configure fallback models. The admin AI settings page can also configure fallback behavior, attempts (1–3), timeout (10–150 seconds), daily limit, and output-token ceiling. Environment defaults are `AI_MAX_ATTEMPTS=3`, `AI_REQUEST_TIMEOUT_MS=75000`, `AI_DAILY_GENERATION_LIMIT=20`, and `AI_MAX_OUTPUT_TOKENS=3600`. `AI_AUTOMATIC_FALLBACK=false` disables automatic free-model selection beyond the configured list. OpenRouter model metadata is cached briefly; only text models whose reported inference pricing is zero are considered.

Generation records contain operational metadata, not API keys or full prompts. They are visible in Admin → AI settings, with filters for model, status, error type, and date. Article drafts are validated before they are stored and still require the existing editorial review; generation never publishes automatically.

Deploy both the `news` Next.js app and the existing Express `server` app so the internal OpenRouter generation endpoint is available. Install the updated server dependencies from `server/package-lock.json` (including Zod), then restart/redeploy both apps so the new model health index and settings are initialized. Configure the environment variables above in Hostinger for the server process, and retain the existing internal service URL/secret configuration for the Next.js app. The first AMP validation in each Node process may fetch the validator runtime from the AMP CDN; allow outbound HTTPS to `cdn.ampproject.org`. Verify `SITE_URL` points to the production origin so canonical URLs and sitemap entries are correct.

After deployment, sign in as a journalist to create and submit a draft, review it as an editor/admin, validate and publish it, then check the standalone story, the sitemap entry, and analytics events.
