# Newsletter scheduler and production cron

## Cron route audit

All four external cron endpoints are implemented by the Next.js App Router in
`news/src/app/api/cron`. The Express service does not implement these cron
paths. All routes accept **GET only** and require
`Authorization: Bearer <CRON_SECRET>`:

| Job | Canonical external URL | Implementation and work performed |
| --- | --- | --- |
| Newsletter delivery | `https://goodmorningindian.com/api/cron/deliver` | Next.js runs the Mongo-backed newsletter scheduler and delivery queue. |
| Notifications | `https://goodmorningindian.com/api/cron/notifications` | Next.js runs the notification worker. |
| Discovery | `https://goodmorningindian.com/api/cron/discovery` | Next.js route calls the Express internal discovery fetch endpoint. It is the only one of these jobs that proxies work to Express. |
| Sports | `https://goodmorningindian.com/api/cron/sports` | Next.js runs sports data synchronization. |

`CRON_SECRET` is read server-side by each external route. An unset secret
returns HTTP 503; a missing or invalid Bearer token returns HTTP 401. Never
prefix it with `NEXT_PUBLIC_` or put its value in source control or logs.

The discovery proxy additionally uses
`DISCOVERY_INTERNAL_SECRET` (preferred) or `PUSH_INTERNAL_SECRET` as the
server-to-server Bearer token. Configure the same value in the Next.js and
Express environments, and set `DISCOVERY_API_URL=https://api.goodmorningindian.com`
in Next.js when that is the Express API host. These internal credentials are
not the external `CRON_SECRET`.

## Browser push configuration

The Express service owns browser push subscriptions and the VAPID private key.
Generate one VAPID key pair with `npx web-push generate-vapid-keys`, then
configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` on the
Express service. Set the exact same public key as
`NEXT_PUBLIC_VAPID_PUBLIC_KEY` on Next.js, and set the same
`PUSH_INTERNAL_SECRET` on both services. Next.js also needs
`PUSH_API_INTERNAL_URL=https://api.goodmorningindian.com` (or the private
Express API URL it can reach). Keep the private key and shared secret out of
browser variables and source control. Do not rotate the key pair unless users
will be asked to resubscribe.

After deployment, `https://goodmorningindian.com/api/push/public-key` should
return JSON containing a non-empty `publicKey`. A 503 or the “not configured”
prompt means the public key is missing or the API service is unreachable.

The root `vercel.json` sends `/api/cron/*` to the Next.js service. A request to
the Express hostname is not a second cron implementation. Do not configure
Hostinger jobs against `api.goodmorningindian.com` or the Express internal
`/api/internal/news-discovery/fetch` route.

## Hostinger schedule

Create these four jobs in Hostinger hPanel → Advanced → Cron Jobs. Replace
`YOUR_CRON_SECRET` with the value configured as `CRON_SECRET` in the
production Next.js environment. The command uses HTTPS and GET; the status
endpoint returns JSON, so do not discard its response while verifying setup.

| Schedule (Asia/Kolkata) | Command |
| --- | --- |
| Every minute: `* * * * *` | `curl --fail --silent --show-error --max-time 50 --request GET --header "Authorization: Bearer YOUR_CRON_SECRET" "https://goodmorningindian.com/api/cron/deliver"` |
| Every minute: `* * * * *` | `curl --fail --silent --show-error --max-time 50 --request GET --header "Authorization: Bearer YOUR_CRON_SECRET" "https://goodmorningindian.com/api/cron/notifications"` |
| Every 30 minutes: `*/30 * * * *` | `curl --fail --silent --show-error --max-time 55 --request GET --header "Authorization: Bearer YOUR_CRON_SECRET" "https://goodmorningindian.com/api/cron/discovery"` |
| Every 15 minutes: `*/15 * * * *` | `curl --fail --silent --show-error --max-time 250 --request GET --header "Authorization: Bearer YOUR_CRON_SECRET" "https://goodmorningindian.com/api/cron/sports"` |

Configure these production variables:

| Variable | Service | Purpose |
| --- | --- | --- |
| `CRON_SECRET` | Next.js | Required external cron Bearer token. |
| `SCHEDULER_INTERVAL_MINUTES=1` | Next.js | Expected newsletter scheduler interval, matching its Hostinger schedule. |
| `SCHEDULER_GRACE_MINUTES=2` | Next.js | Grace after the expected interval; with the defaults health becomes Stalled after 3 minutes without a heartbeat. |
| `SCHEDULER_LOCK_TTL_MS=120000` | Next.js, optional | Mongo scheduler lock lease. The running scheduler renews it and updates the heartbeat. |
| `DELIVERY_MAX_ATTEMPTS=5` | Next.js | Upper bound on automatic delivery/retry attempts. |
| `DISCOVERY_API_URL=https://api.goodmorningindian.com` | Next.js | Express API base URL used by the discovery proxy. |
| `DISCOVERY_INTERNAL_SECRET` | Next.js and Express | Internal discovery proxy Bearer token. `PUSH_INTERNAL_SECRET` remains a supported fallback. |

### Remove duplicate schedules

- Keep exactly one Hostinger job for each of the four URLs above.
- Remove matching jobs configured against `api.goodmorningindian.com`, the
  Express service, or another frontend cron provider.
- Remove any old Vercel cron entries for delivery, notifications, or discovery.
  `news/vercel.json` no longer schedules cron jobs.
- The in-process notification and discovery intervals are disabled by default.
  Leave `NOTIFY_TICK_MS` and `DISCOVERY_TICK_MS` unset (or set to `0`) when
  Hostinger is the canonical trigger.

## Scheduler state, execution safety, and diagnostics

MongoDB stores scheduler timestamps as UTC `Date` values. The dashboard renders
times in `Asia/Kolkata`. `schedulerState` records heartbeat, start/finish,
trigger, status, duration, and the active lock lease. A valid execution writes
its start heartbeat immediately and renews the heartbeat and expiring lock while
processing. Lock acquisition, renewal, and release are conditional on a
per-execution owner token. A stale lock expires and can be taken over. Expired
delivery leases are requeued if a provider send had not started; if a send may
have started, the delivery becomes `UNKNOWN` for review rather than risking a
blind duplicate. Manual “Run scheduler now” uses the same `runSchedulerTick`
service as the external cron.

The newsletter delivery collection has a unique `(editionId, email)` index,
preventing duplicate recipient rows for the same edition. Atomic worker claims
prevent overlapping sends. Provider timeouts with an ambiguous acceptance are
recorded as `UNKNOWN`, not blindly resent. No application-level system can
guarantee exactly-once delivery if the mail provider accepts a message but its
response is lost; inspect the delivery record/provider events before retrying
such an ambiguous result.

`/api/cron/*` returns JSON with `executionId`, `status`, `durationMs`,
`processedCount`, and `failureCount`. HTTP 200 means the job ran successfully,
409 means another execution currently holds its lock, 401 means the Bearer
token is missing or invalid, 503 means `CRON_SECRET` is not configured, and
5xx responses indicate execution failures. The newsletter dashboard refreshes
every 30 seconds and displays the configured interval, next expected run,
heartbeat, trigger, duration, counts, and health (`Healthy`, `Running`,
`Delayed`, `Stalled`, `Failed`, or `Never Run`).

## Reviewing missed editions

Past-window deliveries remain `MISSED`; they are not sent automatically on
recovery. The Scheduler tab previews a bounded batch of up to 200 currently
recoverable missed deliveries. The preview excludes recipients who unsubscribed,
are suppressed, have a prior sent record, exceed the retry limit, or whose
edition is no longer ready. Select individual rows and choose **Retry selected**
to queue them. Requeued work is checked again for subscription and suppression
immediately before send, is limited by `DELIVERY_MAX_ATTEMPTS`, and records
retry outcomes in the delivery-attempt history.

This view reads the production MongoDB data at runtime; repository inspection
does not identify the individual 29 historical records. Review the live preview
and delivery logs before selecting any recipients. No historical newsletter is
automatically resent.
