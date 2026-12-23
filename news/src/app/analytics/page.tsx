import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Offline, PageSkeleton } from "@/components/States";
import {
  fetchAdminDashboard,
  fetchDashboard,
  fetchEditorialMetrics,
  type AdminDashboard,
} from "@/lib/analytics";
import { getSessionUser } from "@/lib/auth";
import { authorAudience } from "@/lib/follows";
import { isEditorial } from "@/lib/roles";

export const metadata: Metadata = { title: "Analytics", robots: { index: false } };

// Day keys are YYYY-MM-DD; show them as MM/DD.
const dayLabel = (day: string) => day.slice(5).replace("-", "/");

async function DashboardContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!isEditorial(user.role)) {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>Analytics</h1>
        <p className="form-note error" role="status">
          Analytics is available to editors, admins and journalists.
        </p>
      </section>
    );
  }

  // Editors and journalists track their own stories; admins get a newsroom view.
  const isAdmin = user.role === "admin";
  const [data, audience, editorialMetrics] = await Promise.all([
    (isAdmin ? fetchAdminDashboard() : fetchDashboard(user.id)).catch(() => null),
    // Every editorial user sees their own follower stats (even the admin,
    // whose own byline may have an audience).
    authorAudience(user.id).catch(() => null),
    isAdmin ? fetchEditorialMetrics().catch(() => null) : Promise.resolve(null),
  ]);
  if (!data) return <Offline />;
  const adminData = isAdmin ? (data as AdminDashboard) : null;

  const { totals, daily, desks, top } = data;
  const maxDaily = Math.max(1, ...daily.map((d) => d.count));
  const maxDesk = Math.max(1, ...desks.map((d) => d.readers));
  const maxGrowth = Math.max(1, ...(audience?.growth.map((day) => day.count) ?? []));
  const viewsPerStory = totals.published
    ? (totals.views / totals.published).toFixed(1)
    : "0.0";

  return (
    <div className="analytics-page">
      <header className="analytics-header">
        <p className="analytics-eyebrow">{isAdmin ? "NEWSROOM · INTERNAL" : "NEWSROOM"}</p>
        <h1>{isAdmin ? "Newsroom analytics" : "Your article performance"}</h1>
        <p>
          {isAdmin
            ? "Slow down story, audience and newsletter activity."
            : "Your stories · readers are signed-in people who opened a story"}
        </p>
      </header>

      <dl className="analytics-kpis analytics-kpis-core">
        <div className="analytics-kpi">
          <dt>Stories</dt>
          <dd>{totals.stories}</dd>
        </div>
        <div className="analytics-kpi">
          <dt>Published</dt>
          <dd>{totals.published}</dd>
        </div>
        <div className="analytics-kpi">
          <dt>Scheduled</dt>
          <dd>{totals.scheduled}</dd>
        </div>
        <div className="analytics-kpi">
          <dt>Article readers</dt>
          <dd>{totals.readers}</dd>
        </div>
        <div className="analytics-kpi">
          <dt>{isAdmin ? "Total views" : "Readers per story"}</dt>
          <dd>
            {isAdmin ? totals.views : totals.perStory}
            {isAdmin && <small>{viewsPerStory} avg / story</small>}
          </dd>
        </div>
      </dl>

      {audience && (
        <section className="analytics-section">
          <div className="analytics-section-heading">
            <h2>Audience — your followers</h2>
            <Link href={`/author/${audience.slug}`} className="analytics-profile-link">
              View public profile →
            </Link>
          </div>
          <dl className="analytics-kpis analytics-kpis-audience">
            <div className="analytics-kpi">
              <dt>Followers</dt>
              <dd>{audience.followers}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>New, 7 days</dt>
              <dd>{audience.new7}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>New, 30 days</dt>
              <dd>{audience.new30}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>Notifications sent</dt>
              <dd>{audience.notified}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>Clicks</dt>
              <dd>{audience.clicks}</dd>
            </div>
            <div className="analytics-kpi analytics-kpi-accent">
              <dt>Click rate</dt>
              <dd>{audience.ctr == null ? "—" : `${audience.ctr}%`}</dd>
            </div>
          </dl>
          <div className="analytics-chart" aria-label="New followers per day, last 14 days">
            <div className="analytics-chart-grid" aria-hidden="true" />
            <div className="analytics-chart-y-axis" aria-hidden="true">
              <span>{maxGrowth}</span>
              <span>{Math.round(maxGrowth / 2)}</span>
              <span>0</span>
            </div>
            <div className="analytics-chart-bars">
              {audience.growth.map((d) => (
                <div
                  key={d.day}
                  className="analytics-chart-column"
                  title={`${d.count} new followers · ${d.day}`}
                  tabIndex={0}
                  aria-label={`${d.count} new followers on ${d.day}`}
                >
                  <i style={{ height: `${(d.count / maxGrowth) * 100}%` }} />
                  <span className="analytics-chart-tooltip" aria-hidden="true">
                    {d.count} followers · {dayLabel(d.day)}
                  </span>
                  <small>{dayLabel(d.day)}</small>
                </div>
              ))}
            </div>
          </div>
          {audience.topArticles.length > 0 && (
            <ol className="analytics-story-list analytics-audience-stories">
              {audience.topArticles.map((story, index) => (
                <li key={story.slug}>
                  <span className="analytics-rank">{index + 1}</span>
                  <div>
                    <h3><Link href={`/article/${story.slug}`}>{story.title}</Link></h3>
                    <span className="analytics-story-label">
                      {story.clicks} notification {story.clicks === 1 ? "click" : "clicks"}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {adminData && (
        <section className="analytics-section">
          <div className="analytics-section-heading">
            <h2>Audience &amp; delivery</h2>
          </div>
          <dl className="analytics-kpis analytics-kpis-delivery">
            <div className="analytics-kpi">
              <dt>Registered members</dt>
              <dd>{adminData.audience.accounts}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>Editorial staff</dt>
              <dd>{adminData.audience.editorial}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>Subscriber addresses</dt>
              <dd>{adminData.audience.subscriberAddresses}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>Newsletter subs</dt>
              <dd>{adminData.audience.subscriptions}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>Emails sent</dt>
              <dd>{adminData.audience.emailsSent}</dd>
            </div>
            <div className="analytics-kpi">
              <dt>Failed / skipped</dt>
              <dd className="analytics-failure-count">
                <span>{adminData.audience.emailsFailed}</span>
                <span>/</span>
                <span>{adminData.audience.emailsSkipped}</span>
              </dd>
            </div>
          </dl>
        </section>
      )}

      <div className="analytics-chart-row">
        <section className="analytics-panel">
          <div className="analytics-section-heading">
            <h2>New readers, last 14 days</h2>
          </div>
          <div className="analytics-chart" aria-label="New readers per day, last 14 days">
            <div className="analytics-chart-grid" aria-hidden="true" />
            <div className="analytics-chart-y-axis" aria-hidden="true">
              <span>{maxDaily}</span>
              <span>{Math.round(maxDaily / 2)}</span>
              <span>0</span>
            </div>
            <div className="analytics-chart-bars">
              {daily.map((d) => (
                <div
                  key={d.day}
                  className="analytics-chart-column"
                  title={`${d.count} new readers · ${d.day}`}
                  tabIndex={0}
                  aria-label={`${d.count} new readers on ${d.day}`}
                >
                  <i style={{ height: `${(d.count / maxDaily) * 100}%` }} />
                  <span className="analytics-chart-tooltip" aria-hidden="true">
                    {d.count} readers · {dayLabel(d.day)}
                  </span>
                  <small>{dayLabel(d.day)}</small>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="analytics-panel">
          <div className="analytics-section-heading">
            <h2>Readers by desk</h2>
          </div>
          {desks.length ? (
            <ul className="analytics-desk-list">
              {desks.map((desk) => (
                <li key={desk.name}>
                  <span className="analytics-desk-name">{desk.name}</span>
                  <span className="analytics-desk-track">
                    <i style={{ width: `${(desk.readers / maxDesk) * 100}%` }} />
                  </span>
                  <span className="analytics-desk-count">{desk.readers}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="analytics-empty">No readers yet.</p>
          )}
        </section>
      </div>

      <div className="analytics-rankings-row">
        <section className="analytics-panel">
          <div className="analytics-section-heading">
            <h2>Top stories</h2>
          </div>
          {top.length ? (
            <ol className="analytics-story-list">
              {top.map((story, index) => (
                <li key={story.slug}>
                  <span className="analytics-rank">{index + 1}</span>
                  <div className="analytics-story-copy">
                    <h3><Link href={`/article/${story.slug}`}>{story.title}</Link></h3>
                    <span className="analytics-story-label">{story.sectionName}</span>
                  </div>
                  <span className="analytics-story-views">{story.views.toLocaleString("en-IN")} views</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="analytics-empty">No published stories yet.</p>
          )}
        </section>

        {adminData && (
          <section className="analytics-panel">
            <div className="analytics-section-heading">
              <h2>Staff performance</h2>
            </div>
            {adminData.staff.length ? (
              <ol className="analytics-staff-list">
                {adminData.staff.slice(0, 5).map((member, index) => (
                  <li key={member.id}>
                    <span className="analytics-rank">{index + 1}</span>
                    <div className="analytics-staff-content">
                      <div className="analytics-staff-heading">
                        <h3>
                          {member.profileSlug ? (
                            <Link href={`/author/${encodeURIComponent(member.profileSlug)}`}>
                              {member.name}
                            </Link>
                          ) : (
                            member.name
                          )}
                        </h3>
                        <span className="analytics-role">{member.role}</span>
                      </div>
                      <p>{member.published} published <span>·</span> {member.readers} readers <span>·</span> {member.views} views</p>
                      <div className="analytics-staff-track" aria-hidden="true">
                        <i style={{ width: `${(member.readers / Math.max(1, ...adminData.staff.map((row) => row.readers))) * 100}%` }} />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="analytics-empty">No staff stories yet.</p>
            )}
          </section>
        )}
      </div>

      {editorialMetrics && (
        <section className="analytics-section analytics-workflow">
          <div className="analytics-section-heading">
            <h2>Editorial workflow</h2>
            <Link href="/newsroom/approvals" className="analytics-profile-link">
              Open approvals →
            </Link>
          </div>
          <div className="metric-strip">
            <div className="metric">
              <span className="metric-value">{editorialMetrics.submitted}</span>
              <span className="metric-label">Submitted</span>
            </div>
            <div className="metric">
              <span className="metric-value">{editorialMetrics.pendingReview}</span>
              <span className="metric-label">Pending</span>
            </div>
            <div className="metric">
              <span className="metric-value">{editorialMetrics.underReview}</span>
              <span className="metric-label">Under review</span>
            </div>
            <div className="metric">
              <span className="metric-value">{editorialMetrics.changesRequested}</span>
              <span className="metric-label">Changes requested</span>
            </div>
            <div className="metric">
              <span className="metric-value">{editorialMetrics.approved}</span>
              <span className="metric-label">Approved</span>
            </div>
            <div className="metric">
              <span className="metric-value">{editorialMetrics.rejected}</span>
              <span className="metric-label">Rejected</span>
            </div>
            <div className="metric">
              <span className="metric-value">
                {editorialMetrics.avgReviewHours == null ? "—" : `${editorialMetrics.avgReviewHours}h`}
              </span>
              <span className="metric-label">Avg. turnaround</span>
            </div>
          </div>

          {editorialMetrics.pendingByDesk.length > 0 && (
            <>
              <h3 className="sub-h">Waiting by desk</h3>
              <ul className="dash-desks">
                {editorialMetrics.pendingByDesk.map((row) => (
                  <li key={row.desk}>
                    <span>{row.desk}</span>
                    <span className="dash-track">
                      <i style={{ width: `${(row.count / Math.max(1, ...editorialMetrics.pendingByDesk.map((d) => d.count))) * 100}%` }} />
                    </span>
                    <span className="market-value">{row.count}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {editorialMetrics.reviewerLoad.length > 0 && (
            <>
              <h3 className="sub-h">Reviewer workload</h3>
              <ol className="trend">
                {editorialMetrics.reviewerLoad.map((reviewer, index) => (
                  <li key={reviewer.name}>
                    <span className="rank">{index + 1}</span>
                    <div>
                      <h3>{reviewer.name}</h3>
                      <span className="kicker muted">
                        {reviewer.approvals} approved · {reviewer.changeRequests} changes · {reviewer.rejections} rejected
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
