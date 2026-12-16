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

The story feature reuses `MONGODB_URI`, `SITE_URL`, `NEWS_API_URL` (or `DISCOVERY_API_URL`), `DISCOVERY_INTERNAL_SECRET` (or `PUSH_INTERNAL_SECRET`), and the existing OpenRouter settings (`AI_ARTICLE_GENERATION_ENABLED`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `AI_PROVIDER`, and `AI_FREE_MODELS_ONLY`). No new secret is required. Article/discovery outline generation is optional; when unavailable, a source-only editable outline is returned.

Deploy both the `news` Next.js app and the existing Express `server` app so the internal OpenRouter generation endpoint is available. The first AMP validation in each Node process may fetch the validator runtime from the AMP CDN; allow outbound HTTPS to `cdn.ampproject.org`. The validator instance is then reused for subsequent requests in that process. Verify `SITE_URL` points to the production origin so canonical URLs and sitemap entries are correct.

After deployment, sign in as a journalist to create and submit a draft, review it as an editor/admin, validate and publish it, then check the standalone story, the sitemap entry, and analytics events.
