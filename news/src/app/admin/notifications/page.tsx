import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/States";
import NotifyComposer from "@/components/admin/NotifyComposer";
import AuthorFollowsPanel from "@/components/admin/AuthorFollowsPanel";
import NotifyActions, { RuleToggle, SettingsForm, SubscriberActions, TestSend } from "@/components/admin/NotifyActions";
import { getSessionUser } from "@/lib/auth";
import { adminFollowOverview } from "@/lib/follows";
import { canNotify } from "@/lib/notifications/permissions";
import {
  fetchCampaignPage,
  fetchDeliveryLogPage,
  fetchSubscriberPage,
  notificationOverview,
} from "@/lib/notifications/queries";
import { getRules } from "@/lib/notifications/rules";
import { getNotifySettings } from "@/lib/notifications/settings";
import { getSectionTree } from "@/lib/api";
import { collections, connect } from "@/lib/db";

export const metadata: Metadata = { title: "Notification centre", robots: { index: false } };

const TABS = [
  ["overview", "Overview"],
  ["create", "Create"],
  ["campaigns", "Campaigns"],
  ["scheduled", "Scheduled"],
  ["automations", "Automations"],
  ["templates", "Templates"],
  ["subscribers", "Subscribers"],
  ["authors", "Authors"],
  ["logs", "Delivery logs"],
  ["settings", "Settings"],
] as const;

type Tab = (typeof TABS)[number][0];
type Props = { searchParams: Promise<Record<string, string | undefined>> };

const fmt = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

const STATUS_TONE: Record<string, string> = {
  DRAFT: "muted", PENDING_APPROVAL: "warn", SCHEDULED: "info", QUEUED: "info",
  PROCESSING: "info", COMPLETED: "ok", PARTIAL_FAILURE: "warn", FAILED: "bad", CANCELLED: "muted",
};

function Chip({ status }: { status: string }) {
  return <span className={`chip ${STATUS_TONE[status] ?? "muted"}`}>{status.replaceAll("_", " ")}</span>;
}

function Pager({ page, total, per, qs }: { page: number; total: number; per: number; qs: string }) {
  const pages = Math.max(1, Math.ceil(total / per));
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Pagination">
      {page > 1 && <Link href={`${qs}page=${page - 1}`}>← Newer</Link>}
      <span>Page {page} of {pages}</span>
      {page < pages && <Link href={`${qs}page=${page + 1}`}>Older →</Link>}
    </nav>
  );
}

async function OverviewTab({ days }: { days: number }) {
  await connect();
  const [stats, upcoming, recent, failures] = await Promise.all([
    notificationOverview(days),
    collections.notificationCampaigns
      .find({ status: { $in: ["SCHEDULED", "QUEUED"] } })
      .sort({ sendAt: 1 })
      .limit(5)
      .toArray(),
    collections.notificationCampaigns.find({}).sort({ createdAt: -1 }).limit(6).toArray(),
    collections.notificationDeliveryLogs
      .find({ status: { $in: ["FAILED", "UNKNOWN"] } })
      .sort({ updatedAt: -1 })
      .limit(8)
      .toArray(),
  ]);
  const card = (label: string, value: React.ReactNode, hint?: string) => (
    <div key={label}><dt>{label}</dt><dd>{value}{hint ? <small>{hint}</small> : null}</dd></div>
  );
  const maxDaily = Math.max(1, ...stats.notifications.daily.map((d) => d.accepted + d.failed));
  const maxGrowth = Math.max(1, ...stats.subscriptions.growth.map((d) => d.count));
  return (
    <>
      <p className="side-note">
        Showing {days} days · Push service “accepted” means the browser vendor’s push service took
        the request — it is not confirmed delivery to a device. Only “device received” rows are
        receipts actually reported by service workers.
      </p>
      <dl className="profile-stats nc-stats">
        {card("Active push subscriptions", stats.subscriptions.active, `${stats.subscriptions.uniqueUsers} signed-in · ${stats.subscriptions.anonymous} anonymous`)}
        {card("Notifications created today", stats.notifications.createdToday)}
        {card("Queued / processing", stats.notifications.queued)}
        {card("Push requests accepted", stats.notifications.accepted)}
        {card("Device received (reported)", stats.notifications.deviceReceived)}
        {card("Failed requests", stats.notifications.failed)}
        {card("In-app reads", stats.notifications.inappRead)}
        {card("Clicks", stats.notifications.clicked)}
        {card("Click-through", stats.notifications.ctr == null ? "—" : `${stats.notifications.ctr}%`, "clicks ÷ measurable interactions")}
        {card("Scheduled campaigns", stats.notifications.scheduledCampaigns)}
        {card("Expired subscriptions", stats.subscriptions.expired)}
      </dl>

      <div className="admin-grid">
        <section className="side-block">
          <h2 className="rule-heading">Push sends per day</h2>
          {stats.notifications.daily.length ? (
            <ul className="nc-bars">
              {stats.notifications.daily.map((d) => (
                <li key={d.date} title={`${d.date}: ${d.accepted} accepted, ${d.failed} failed`}>
                  <span className="nc-bar-date">{d.date.slice(5)}</span>
                  <span className="nc-bar-track">
                    <i className="nc-bar ok" style={{ width: `${(d.accepted / maxDaily) * 100}%` }} />
                    <i className="nc-bar bad" style={{ width: `${(d.failed / maxDaily) * 100}%` }} />
                  </span>
                  <span className="nc-bar-n">{d.accepted}{d.failed ? ` +${d.failed}✗` : ""}</span>
                </li>
              ))}
            </ul>
          ) : <p className="side-note">No sends in this window.</p>}
        </section>
        <section className="side-block">
          <h2 className="rule-heading">Subscriber growth (30d)</h2>
          {stats.subscriptions.growth.length ? (
            <ul className="nc-bars">
              {stats.subscriptions.growth.map((d) => (
                <li key={d.date} title={`${d.date}: ${d.count} new`}>
                  <span className="nc-bar-date">{d.date.slice(5)}</span>
                  <span className="nc-bar-track">
                    <i className="nc-bar" style={{ width: `${(d.count / maxGrowth) * 100}%` }} />
                  </span>
                  <span className="nc-bar-n">{d.count}</span>
                </li>
              ))}
            </ul>
          ) : <p className="side-note">No new subscriptions yet.</p>}
        </section>
      </div>

      <div className="admin-grid">
        <section className="side-block">
          <h2 className="rule-heading">Upcoming scheduled</h2>
          {upcoming.length ? (
            <ul className="nc-minilist">
              {upcoming.map((c) => (
                <li key={String(c._id)}>
                  <div>
                    <strong>{c.name}</strong>
                    <small>{c.type.replaceAll("_", " ")} · {c.channels.join(" + ")}</small>
                  </div>
                  <span className="nc-when">{c.sendAt ? fmt.format(new Date(c.sendAt)) : "now"}</span>
                </li>
              ))}
            </ul>
          ) : <p className="side-note">Nothing scheduled — automation rules will queue here.</p>}
        </section>
        <section className="side-block">
          <h2 className="rule-heading">Recent campaigns</h2>
          {recent.length ? (
            <ul className="nc-minilist">
              {recent.map((c) => (
                <li key={String(c._id)}>
                  <div>
                    <strong>{c.name}</strong>
                    <small>{c.type.replaceAll("_", " ")} · {c.createdBy?.name || "system"}</small>
                  </div>
                  <Chip status={c.status} />
                </li>
              ))}
            </ul>
          ) : <p className="side-note">No campaigns yet — create one from the Create tab.</p>}
        </section>
      </div>

      <section className="side-block">
        <h2 className="rule-heading">Failed deliveries</h2>
        {failures.length ? (
          <div className="admin-table">
            <table>
              <thead><tr><th>When</th><th>Status</th><th>Attempts</th><th>HTTP</th><th>Reason</th></tr></thead>
              <tbody>
                {failures.map((l) => (
                  <tr key={String(l._id)}>
                    <td>{l.updatedAt ? fmt.format(new Date(l.updatedAt)) : "—"}</td>
                    <td>{String(l.status).replaceAll("_", " ")}</td>
                    <td>{l.attempts}</td>
                    <td>{l.responseCode ?? "—"}</td>
                    <td className="nc-err">{l.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="side-note">No failed deliveries — clean window.</p>}
      </section>
    </>
  );
}

async function CampaignsTab({ sp }: { sp: Record<string, string | undefined> }) {
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await fetchCampaignPage({ page, status: sp.status, type: sp.type, q: sp.q });
  const campaigns = data.campaigns.map((c) => ({ ...c, _id: String(c._id), createdAt: c.createdAt?.toISOString?.() ?? "", sendAt: c.sendAt?.toISOString?.() }));
  const qs = (extra: string) => `?tab=campaigns${sp.status ? `&status=${sp.status}` : ""}${sp.type ? `&type=${sp.type}` : ""}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}${extra}`;
  return (
    <>
      <form className="nc-filter" action="/admin/notifications" method="get">
        <input type="hidden" name="tab" value="campaigns" />
        <input type="search" name="q" placeholder="Search campaigns" defaultValue={sp.q ?? ""} />
        <select name="status" defaultValue={sp.status ?? ""}>
          <option value="">All statuses</option>
          {Object.keys(STATUS_TONE).map((s) => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}
        </select>
        <button className="button ghost small" type="submit">Filter</button>
      </form>
      <div className="admin-table">
        <table>
          <thead>
            <tr>
              <th>Campaign</th><th>Type</th><th>Channels</th><th>By</th><th>Created</th><th>Scheduled</th>
              <th>Push accepted</th><th>Failed</th><th>Reads</th><th>Clicks</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((c) => (
              <tr key={c._id}>
                <td>
                  <strong>{c.name}</strong>
                  {c.testMode ? <small className="side-note"> test send</small> : null}
                  {c.error ? <small className="nc-err" title={c.error}>{c.error}</small> : null}
                </td>
                <td>{c.type.replaceAll("_", " ")}</td>
                <td>{c.channels.join(" + ")}</td>
                <td>{c.createdBy?.name || c.createdBy?.email || "system"}</td>
                <td>{c.createdAt ? fmt.format(new Date(c.createdAt)) : "—"}</td>
                <td>{c.sendAt ? fmt.format(new Date(c.sendAt)) : "—"}</td>
                <td>{c.stats?.pushAccepted ?? 0}</td>
                <td>{c.stats?.pushFailed ?? 0}</td>
                <td>{c.stats?.inappRead ?? 0}</td>
                <td>{c.stats?.clicked ?? 0}</td>
                <td><Chip status={c.status} /></td>
                <td><NotifyActions id={c._id} status={c.status} name={c.name} /></td>
              </tr>
            ))}
            {!campaigns.length && (
              <tr><td colSpan={12} className="side-note">No campaigns match this filter.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} total={data.total} per={data.per} qs={qs("&")} />
    </>
  );
}

async function ScheduledTab() {
  await connect();
  const campaigns = await collections.notificationCampaigns
    .find({ status: { $in: ["SCHEDULED", "QUEUED"] } })
    .sort({ sendAt: 1 })
    .limit(50)
    .toArray();
  return (
    <div className="admin-table">
      <table>
        <thead>
          <tr><th>Campaign</th><th>Type</th><th>Scheduled for</th><th>Channels</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
          {campaigns.map((c) => (
            <tr key={String(c._id)}>
              <td><strong>{c.name}</strong></td>
              <td>{c.type.replaceAll("_", " ")}</td>
              <td>{c.sendAt ? fmt.format(new Date(c.sendAt)) : "now"}</td>
              <td>{c.channels.join(" + ")}</td>
              <td><Chip status={c.status} /></td>
              <td><NotifyActions id={String(c._id)} status={c.status} name={c.name} /></td>
            </tr>
          ))}
          {!campaigns.length && (
            <tr><td colSpan={6} className="side-note">Nothing scheduled — automation rules will appear here once queued.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

async function AutomationsTab() {
  const rules = await getRules();
  return (
    <>
      <p className="side-note">
        Rules stay off until configured and enabled. Schedules run in their own timezone via the
        durable job queue — content is only sent when real articles/data qualify, never fabricated.
      </p>
      <div className="admin-table">
        <table>
          <thead>
            <tr><th>Rule</th><th>Schedule</th><th>Channels</th><th>Priority</th><th>Last run</th><th>Last result</th><th>Enabled</th></tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr key={String(rule._id)}>
                <td>
                  <strong>{rule.name}</strong>
                  <p className="side-note" style={{ margin: "2px 0 0" }}>{rule.description}</p>
                </td>
                <td>
                  {rule.schedule.kind}
                  {rule.schedule.kind !== "event" ? ` · ${rule.schedule.time} ${rule.schedule.timeZone}` : ""}
                </td>
                <td>{rule.channels.join(" + ")}</td>
                <td>{rule.priority}</td>
                <td>{rule.lastRunAt ? fmt.format(new Date(rule.lastRunAt)) : "never"}</td>
                <td>{rule.lastResult ?? "—"}</td>
                <td><RuleToggle id={String(rule._id)} enabled={rule.enabled} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function SubscribersTab({ sp }: { sp: Record<string, string | undefined> }) {
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await fetchSubscriberPage({
    page, status: sp.status, kind: sp.kind, browser: sp.browser, q: sp.q,
  });
  const rows = data.subscribers.map((s) => ({
    ...s, _id: String(s._id),
    createdAt: s.createdAt?.toISOString?.() ?? "",
    lastSeenAt: s.lastSeenAt?.toISOString?.() ?? null,
  }));
  return (
    <>
      <form className="nc-filter" action="/admin/notifications" method="get">
        <input type="hidden" name="tab" value="subscribers" />
        <input type="search" name="q" placeholder="Search device or install id" defaultValue={sp.q ?? ""} />
        <select name="kind" defaultValue={sp.kind ?? ""}>
          <option value="">All subscribers</option>
          <option value="authenticated">Signed-in</option>
          <option value="anonymous">Anonymous</option>
        </select>
        <select name="status" defaultValue={sp.status ?? ""}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="deactivated">Deactivated</option>
        </select>
        <button className="button ghost small" type="submit">Filter</button>
      </form>
      <p className="side-note">
        Subscription endpoints and encryption keys are never shown — they are delivery credentials.
      </p>
      <div className="admin-table">
        <table>
          <thead>
            <tr><th>Install</th><th>Account</th><th>Browser</th><th>Device</th><th>Subscribed</th><th>Last seen</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s._id}>
                <td><code>{String(s.anonId).slice(0, 8)}…</code></td>
                <td>{s.userId ? "Signed-in" : "Anonymous"}</td>
                <td>{s.device?.browser || "—"}</td>
                <td>{[s.device?.formFactor, s.device?.os].filter(Boolean).join(" · ") || "—"}</td>
                <td>{s.createdAt ? fmt.format(new Date(s.createdAt)) : "—"}</td>
                <td>{s.lastSeenAt ? fmt.format(new Date(s.lastSeenAt)) : "—"}</td>
                <td>{s.status}</td>
                <td>{s.status === "active" ? <SubscriberActions id={s._id} /> : null}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="side-note">No subscriptions match.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} total={data.total} per={data.per} qs={`?tab=subscribers&`} />
    </>
  );
}

async function LogsTab({ sp }: { sp: Record<string, string | undefined> }) {
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await fetchDeliveryLogPage({ page, campaignId: sp.campaign, status: sp.status });
  const logs = data.logs.map((l) => ({
    ...l, _id: String(l._id),
    campaignId: l.campaignId ? String(l.campaignId) : null,
    createdAt: l.createdAt?.toISOString?.() ?? "",
    sentAt: l.sentAt?.toISOString?.() ?? null,
  }));
  return (
    <>
      <form className="nc-filter" action="/admin/notifications" method="get">
        <input type="hidden" name="tab" value="logs" />
        <select name="status" defaultValue={sp.status ?? ""}>
          <option value="">All statuses</option>
          {["QUEUED", "PROCESSING", "ACCEPTED", "DEVICE_RECEIVED", "FAILED", "EXPIRED", "SKIPPED", "CANCELLED"].map((s) => (
            <option key={s} value={s}>{s.replaceAll("_", " ")}</option>
          ))}
        </select>
        <button className="button ghost small" type="submit">Filter</button>
      </form>
      <div className="admin-table">
        <table>
          <thead>
            <tr><th>When</th><th>Campaign</th><th>Recipient</th><th>Status</th><th>Attempts</th><th>HTTP</th><th>Reason</th></tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l._id}>
                <td>{l.createdAt ? fmt.format(new Date(l.createdAt)) : "—"}</td>
                <td>{l.campaignId ? <Link href={`?tab=logs&campaign=${l.campaignId}`}><code>{l.campaignId.slice(-8)}</code></Link> : "—"}</td>
                <td>{l.userId ? "reader" : l.anonId ? "anonymous" : "—"}</td>
                <td>{l.status.replaceAll("_", " ")}</td>
                <td>{l.attempts}</td>
                <td>{l.responseCode ?? "—"}</td>
                <td className="nc-err">{l.error ?? ""}</td>
              </tr>
            ))}
            {!logs.length && <tr><td colSpan={7} className="side-note">No deliveries recorded yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} total={data.total} per={data.per} qs={`?tab=logs&${sp.campaign ? `campaign=${sp.campaign}&` : ""}`} />
    </>
  );
}

async function TemplatesTab() {
  await connect();
  const templates = await collections.notificationTemplates.find({}).sort({ name: 1 }).toArray();
  return (
    <div className="admin-table">
      <table>
        <thead><tr><th>Name</th><th>Type</th><th>Title</th><th>Body</th></tr></thead>
        <tbody>
          {templates.map((t) => (
            <tr key={String(t._id)}>
              <td><strong>{t.name}</strong></td>
              <td>{t.type.replaceAll("_", " ")}</td>
              <td>{t.title}</td>
              <td>{t.body}</td>
            </tr>
          ))}
          {!templates.length && (
            <tr><td colSpan={4} className="side-note">No templates yet — create campaigns from the Create tab.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

async function AuthorsTab() {
  const [data, failedJobs] = await Promise.all([
    adminFollowOverview(),
    collections.notificationJobs
      .find({ kind: "article-notify", status: "FAILED" })
      .sort({ updatedAt: -1 })
      .limit(10)
      .toArray(),
  ]);
  const card = (label: string, value: React.ReactNode, hint?: string) => (
    <div key={label}><dt>{label}</dt><dd>{value}{hint ? <small>{hint}</small> : null}</dd></div>
  );
  const maxGrowth = Math.max(1, ...data.growth.map((d) => d.count));
  return (
    <>
      <p className="side-note">
        Author &amp; desk follows. “Accepted” means the push service took the request — not confirmed
        device delivery.
      </p>
      <dl className="profile-stats nc-stats">
        {card("Author follows", data.totalAuthorFollows)}
        {card("Unique followers", data.uniqueFollowers)}
        {card("Desk follows", data.totalDeskFollows)}
        {card("Push attempts", data.delivery.attempted)}
        {card("Push accepted", data.delivery.accepted)}
        {card("Push failed", data.delivery.failed)}
        {card("Notification clicks", data.delivery.clicks)}
      </dl>

      <section className="side-block">
        <h2 className="rule-heading">Follow growth (30d)</h2>
        {data.growth.length ? (
          <ul className="nc-bars">
            {data.growth.map((d) => (
              <li key={d.day} title={`${d.day}: ${d.count} new follows`}>
                <span className="nc-bar-date">{d.day.slice(5)}</span>
                <span className="nc-bar-track">
                  <i className="nc-bar" style={{ width: `${(d.count / maxGrowth) * 100}%` }} />
                </span>
                <span className="nc-bar-n">{d.count}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="side-note">No follows in this window.</p>
        )}
      </section>

      <AuthorFollowsPanel
        settings={data.settings}
        topJournalists={data.topJournalists}
        topEditors={data.topEditors}
      />

      <section className="side-block">
        <h2 className="rule-heading">Failed publish jobs</h2>
        {failedJobs.length ? (
          <div className="admin-table">
            <table>
              <thead><tr><th>Job</th><th>Attempts</th><th>Last error</th><th>Updated</th></tr></thead>
              <tbody>
                {failedJobs.map((job) => (
                  <tr key={String(job._id)}>
                    <td><code>{job.idempotencyKey ?? String(job._id).slice(-8)}</code></td>
                    <td>{job.attempts}</td>
                    <td className="nc-err">{job.lastError ?? "—"}</td>
                    <td>{job.updatedAt ? fmt.format(new Date(job.updatedAt)) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="side-note">No failed publish jobs.</p>
        )}
      </section>
    </>
  );
}

async function SettingsTab() {
  const settings = await getNotifySettings();
  return (
    <>
      <p className="side-note">
        Centre-wide limits — per-reader overrides live in each reader’s notification preferences.
      </p>
      <SettingsForm initial={settings} />
      {canNotify((await getSessionUser())?.role, "test") && (
        <section className="side-block" style={{ marginTop: 24 }}>
          <h2 className="rule-heading">Send a test notification</h2>
          <p className="side-note">Delivered only to your own subscribed devices on this account.</p>
          <TestSend />
        </section>
      )}
    </>
  );
}

async function Body({ searchParams }: Props) {
  const sp = await searchParams;
  const user = await getSessionUser();
  if (!user || user.role !== "admin") redirect("/");
  const tab = (TABS.some(([id]) => id === sp.tab) ? sp.tab : "overview") as Tab;
  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30;

  const sections = tab === "create" ? await getSectionTree() : null;

  return (
    <>
      <header className="admin-head">
        <div>
          <p className="kicker">Admin</p>
          <h1>Notification centre</h1>
        </div>
        <p className="admin-links">
          <Link href="/admin/newsletters" className="more">Newsletter centre →</Link>{" "}
          <Link href="/admin" className="more">Subscriptions admin →</Link>
        </p>
      </header>
      <nav className="nc-tabs" aria-label="Notification centre">
        {TABS.map(([id, label]) => {
          if (id === "create" && !canNotify(user.role, "create")) return null;
          if (id === "automations" && !canNotify(user.role, "manageRules")) return null;
          if (id === "logs" && !canNotify(user.role, "viewLogs")) return null;
          if (id === "subscribers" && !canNotify(user.role, "viewLogs")) return null;
          if (id === "settings" && !canNotify(user.role, "manageSettings")) return null;
          return (
            <Link key={id} href={`?tab=${id}`} className={`nc-tab${tab === id ? " on" : ""}`}>
              {label}
            </Link>
          );
        })}
        {tab === "overview" && (
          <span className="nc-range">
            {[7, 30, 90].map((d) => (
              <Link key={d} href={`?tab=overview&days=${d}`} className={days === d ? "on" : ""}>{d}d</Link>
            ))}
          </span>
        )}
      </nav>
      {tab === "overview" && <OverviewTab days={days} />}
      {tab === "create" && (
        <NotifyComposer
          sections={(sections ?? []).map((s) => ({ slug: s.slug, name: s.name }))}
          canGlobal={canNotify(user.role, "sendGlobal")}
          canBreaking={canNotify(user.role, "sendBreaking")}
          canSchedule={canNotify(user.role, "schedule")}
        />
      )}
      {tab === "campaigns" && <CampaignsTab sp={sp} />}
      {tab === "scheduled" && <ScheduledTab />}
      {tab === "automations" && <AutomationsTab />}
      {tab === "templates" && <TemplatesTab />}
      {tab === "subscribers" && <SubscribersTab sp={sp} />}
      {tab === "authors" && <AuthorsTab />}
      {tab === "logs" && <LogsTab sp={sp} />}
      {tab === "settings" && <SettingsTab />}
    </>
  );
}

export default function AdminNotificationsPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Body {...props} />
    </Suspense>
  );
}
