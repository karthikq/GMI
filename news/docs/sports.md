# Sports Centre setup

The Sports Centre is served by Next.js API routes and stores normalized match
snapshots, request counts, configuration, follows, and predictions in the
existing MongoDB database. Provider credentials are read only by the server.
Do not use `NEXT_PUBLIC_` prefixes for sports credentials.

`SPORTS_DATA_ENABLED` defaults to `false`. While it is unset or false, public
score, fixture, result, standings, ranking, statistics, prediction, team and
player-data pages and APIs stay hidden, sports widgets do not mount, and the
scheduled sports sync is skipped. Set it to `true` only when these data
features should be available; editorial sports stories and subsection pages
remain available either way.

The Sports editorial desk has 32 canonical subsections, configured in
`src/lib/sports/sections.ts`. Apply the idempotent category migration from the
server package after deployment with `npm run migrate:taxonomy`. It upserts
missing categories, preserves legacy Formula 1 articles and routes the former
`/sports/formula-1` URL to Motorsport, and hides obsolete sports-only
categories without deleting articles.

Explore Sports cards use original, locally bundled sport illustrations in
`public/sports/*.webp`. Administrators can replace card art and subsection
hero banners from **Admin → Page layouts**; uploaded images are converted to
WebP and stored in MongoDB. Only upload artwork the newsroom owns or has
permission to publish.

## Provider access and licensing gate

Adapters are included for CricketData (`api.cricapi.com`) and API-Football
(`v3.football.api-sports.io`). Their terms/pricing pages could not be verified
from this environment. Before enabling publication, review the provider's
current contract for commercial publication, attribution, display/branding,
territory, caching, and redistribution. Confirm that the specific subscription
permits Good Morning Indian's intended use; obtain written clarification if
needed. This is an operator/compliance step, not a legal determination made by
the application.

Set the corresponding server environment variables only after that review:

```text
CRICKETDATA_API_KEY=<server-side CricketData key>
CRICKETDATA_COMMERCIAL_LICENSE_CONFIRMED=true
CRICKETDATA_DAILY_REQUEST_LIMIT=100

API_FOOTBALL_KEY=<server-side API-Football key>
API_FOOTBALL_COMMERCIAL_LICENSE_CONFIRMED=true
API_FOOTBALL_DAILY_REQUEST_LIMIT=100
```

The two `*_COMMERCIAL_LICENSE_CONFIRMED` flags are explicit deployment
attestations. They do not grant rights or replace provider terms. Until a
provider has both a key and a `true` confirmation, the app does not call it.
`SPORTS_PROVIDER_MAX_REQUESTS_PER_DAY` is an optional shared fallback for
provider-specific daily caps. The admin dashboard reports local use against
that cap; subscription quota remaining is not inferred.

CricketData and API-Football account/setup pages:

- <https://cricketdata.org/>
- <https://www.api-football.com/>

`CRICKETDATA_DAILY_REQUEST_LIMIT` and `API_FOOTBALL_DAILY_REQUEST_LIMIT` are
local safety caps, not provider subscription quotas. Set
`SPORTS_PROVIDER_MAX_REQUESTS_PER_DAY` only as the fallback when a
provider-specific cap is unset. Provider calls, including retries, count
toward the local cap.

## Synchronization

Configure an external scheduler to request
`GET https://<site>/api/cron/sports` once per minute with:

```http
Authorization: Bearer <CRON_SECRET>
```

The endpoint is intentionally unavailable when `CRON_SECRET` is unset. It
refreshes only after the configured cache interval expires. Live, upcoming,
and completed data use the intervals in **Admin → Sports Data**. API reads
share the Mongo cache and a distributed refresh lease, so visitors do not each
trigger provider requests. Provider calls are deduplicated, quota-capped,
retried with backoff, and stale cache responses include a visible stale
indicator and last-success timestamp.

OpenFootball and Cricsheet imports run on this endpoint when automatic sync is
enabled and the configured interval (six hours by default) has elapsed. The
first Cricsheet run downloads the full JSON archive; later runs use the recent
additions archive. OpenFootball uses the Git tree/blob hashes to import changed
JSON season files. These imports run on the backend, use bounded batches and
bulk upserts, and do not run on visitor match requests. Manual sync is available
from **Admin → Sports Data**. `CRON_SECRET` is required; no sports-provider API
key is required for these open-data imports.

## Current provider coverage

### OpenFootball (football)

The [OpenFootball football.json datasets](https://github.com/openfootball/football.json)
are public-domain JSON. The importer discovers available seasons and
competitions from the repository's Git tree, then upserts changed season files.
Fixtures and completed results appear in Match Centre. Standings are calculated
from completed scores using a basic three-points-for-a-win, one-for-a-draw
table. OpenFootball fixture data does not provide authoritative league tables,
deduction rules, tie-break order or group metadata, so calculated tables are
informational and may not match an official competition table. Results with no
full-time score are not treated as completed. This source provides no verified
live coverage; it is never labeled live.

### Cricsheet (cricket)

The [Cricsheet JSON datasets](https://cricsheet.org/downloads/) include
historical scorecards, deliveries, batter/bowler figures, wickets and match
results. The JSON data is distributed under
[ODC Attribution 1.0](https://opendatacommons.org/licenses/by/1.0/). The match
details and player profile pages attribute Cricsheet and link to that licence.
Cricsheet records are historical and are never labeled live. No official
Cricsheet player biographies or current live scores are imported.

### Manual Match Manager and legacy providers

Authorized sports editors can publish original, manually collected live
coverage in **Admin → Sports → Live Match Manager**. Only this verified editor
workflow (or an enabled, licensed live provider) can produce a live status.
Editors are responsible for ensuring that any external information they enter
is independently collected or appropriately licensed.

CricketData and API-Football adapters remain available but disabled by default.
They require server-side credentials and the explicit licensing attestation
described above before being used. Their response fields are rendered only
when supplied by the provider; the application does not synthesize missing
live events, scorecards, lineups, or statistics.

## Data collections and API

Sports data is stored in `sportsMatches`, `sportsTeams`, `sportsPlayers`,
`sportsPlayerPerformances`, `sportsSyncStates`, and the existing `sportsData`
cache collection. Match feeds and profile history are paginated with a maximum
of ten matches per page.

Public readers:

- `GET /api/sports/matches`
- `GET /api/sports/standings`
- `GET /api/sports/teams/:id?sport=football|cricket`
- `GET /api/sports/players/:id`
- `GET /api/sports/statistics?sport=cricket`

Administration:

- `GET /api/cron/sports` — authenticated scheduled synchronization via
  `Authorization: Bearer <CRON_SECRET>`.
- `GET|POST /api/admin/sports` — provider settings and manual synchronization.
- `GET /api/admin/sports/teams?sport=football|cricket` — authorized team choices
  for configuring a head-to-head Section Layout block.
- `GET|POST /api/admin/sports/manual` and
  `PATCH /api/admin/sports/manual/:id` — editor-only manual match management.

The production scheduler must invoke the cron endpoint at least once each
configured sync interval; the existing once-per-minute cadence is safe because
the service checks timestamps and does not re-import on every request.

## Limitations

Open-data imports provide historical football/cricket records, not live feeds.
Football tables use basic scoring rules and cannot account for official
competition-specific adjustments or group boundaries. OpenFootball currently
does not provide verified lineups, goal events or live match minutes.
Cricsheet provides ball-by-ball data where present but not live updates or
editorial player biographies. Current-data availability and archive formats
remain controlled by the upstream projects. No sample or mock match data is
added to production.

Sports follows use the existing notification preferences and native campaign/
Web Push delivery system. A match transition or score change queues alerts for
followers who enabled in-app or push notifications. The initial cache fill is
not treated as an event, and delivery still depends on the existing channel
configuration, active Web Push subscription, and the existing notification
delivery worker/scheduler. Queueing failures are surfaced as sync warnings.

One-per-match community predictions are available; predictions close at the
scheduled start or when the provider marks a match live, and correct
provider-declared winners award a profile badge. There is no monetary betting,
prize, or reward.
