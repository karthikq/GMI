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

  return (
    <>
      <header className="page-head">
        <p className="kicker">{isAdmin ? "Admin" : "Newsroom"}</p>
        <h1>{isAdmin ? "Newsroom analytics" : "Your article performance"}</h1>
        <p>
          {isAdmin
            ? "Sitewide story, audience and newsletter activity."
            : "Your stories · readers are signed-in people who opened a story"}
        </p>
      </header>

      <dl className="profile-stats">
        <div>
          <dt>Stories</dt>
          <dd>{totals.stories}</dd>
        </div>
        <div>
          <dt>Published</dt>
          <dd>{totals.published}</dd>
        </div>
        <div>
          <dt>Scheduled</dt>
          <dd>{totals.scheduled}</dd>
        </div>
        <div>
          <dt>Readers</dt>
          <dd>{totals.readers}</dd>
        </div>
        <div>
          <dt>{isAdmin ? "Views" : "Readers per story"}</dt>
          <dd>{isAdmin ? totals.views : totals.perStory}</dd>
        </div>
      </dl>

      {audience && (
        <section className="section-block">
          <div className="section-head">
            <h2>Audience — your followers</h2>
            <Link href={`/author/${audience.slug}`} className="more">
              Your public profile →
            </Link>
          </div>
          <dl className="profile-stats">
            <div>
              <dt>Followers</dt>
              <dd>{audience.followers}</dd>
            </div>
            <div>
              <dt>New, 7 days</dt>
              <dd>{audience.new7}</dd>
            </div>
            <div>
              <dt>New, 30 days</dt>
              <dd>{audience.new30}</dd>
            </div>
            <div>
              <dt>Notifications sent</dt>
              <dd>{audience.notified}</dd>
            </div>
            <div>
              <dt>Clicks</dt>
              <dd>{audience.clicks}</dd>
            </div>
            <div>
              <dt>Click rate</dt>
              <dd>{audience.ctr == null ? "—" : `${audience.ctr}%`}</dd>
            </div>
          </dl>
          <div className="dash-bars" role="img" aria-label="New followers per day, last 14 days">
            {audience.growth.map((d) => (
              <div key={d.day} className="dash-bar" title={`${d.count} new followers`}>
                <i
                  style={{
                    height: `${(d.count / Math.max(1, ...audience.growth.map((g) => g.count))) * 100}%`,
                  }}
                />
                <small>{dayLabel(d.day)}</small>
              </div>
            ))}
          </div>
          {audience.topArticles.length > 0 && (
            <ol className="trend">
              {audience.topArticles.map((story) => (
                <li key={story.slug}>
                  <div>
                    <h3>
                      <Link href={`/article/${story.slug}`}>{story.title}</Link>
                    </h3>
                    <span className="kicker muted">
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
        <section className="section-block">
          <div className="section-head">
            <h2>Audience &amp; delivery</h2>
          </div>
          <dl className="profile-stats">
            <div>
              <dt>Accounts</dt>
              <dd>{adminData.audience.accounts}</dd>
            </div>
            <div>
              <dt>Editorial staff</dt>
              <dd>{adminData.audience.editorial}</dd>
            </div>
            <div>
              <dt>Subscriber addresses</dt>
              <dd>{adminData.audience.subscriberAddresses}</dd>
            </div>
            <div>
              <dt>Newsletter subscriptions</dt>
              <dd>{adminData.audience.subscriptions}</dd>
            </div>
            <div>
              <dt>Emails sent</dt>
              <dd>{adminData.audience.emailsSent}</dd>
            </div>
            <div>
              <dt>Failed / skipped</dt>
              <dd>
                {adminData.audience.emailsFailed} / {adminData.audience.emailsSkipped}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <div className="interior">
        <div>
          <section>
            <div className="section-head">
              <h2>New readers, last 14 days</h2>
            </div>
            <div className="dash-bars" role="img" aria-label="New readers per day">
              {daily.map((d) => (
                <div key={d.day} className="dash-bar" title={`${d.count} new readers`}>
                  <i style={{ height: `${(d.count / maxDaily) * 100}%` }} />
                  <small>{dayLabel(d.day)}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="section-block">
            <div className="section-head">
              <h2>Top stories</h2>
            </div>
            {top.length ? (
              <ol className="trend">
                {top.map((story, index) => (
                  <li key={story.slug}>
                    <span className="rank">{index + 1}</span>
                    <div>
                      <h3>
                        <Link href={`/article/${story.slug}`}>{story.title}</Link>
                      </h3>
                      <span className="kicker muted">
                        {story.sectionName} · {story.readers} {story.readers === 1 ? "reader" : "readers"}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="side-note">No published stories yet.</p>
            )}
          </section>

          {editorialMetrics && (
            <section className="section-block">
              <div className="section-head">
                <h2>Editorial workflow</h2>
                <Link href="/newsroom/approvals" className="more">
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
                    {editorialMetrics.avgReviewHours == null
                      ? "—"
                      : `${editorialMetrics.avgReviewHours}h`}
                  </span>
                  <span className="metric-label">Avg. turnaround</span>
                </div>
              </div>

              {editorialMetrics.pendingByDesk.length ? (
                <>
                  <h3 className="sub-h">Waiting by desk</h3>
                  <ul className="dash-desks">
                    {editorialMetrics.pendingByDesk.map((row) => (
                      <li key={row.desk}>
                        <span>{row.desk}</span>
                        <span className="dash-track">
                          <i
                            style={{
                              width: `${(row.count / Math.max(1, ...editorialMetrics.pendingByDesk.map((d) => d.count))) * 100}%`,
                            }}
                          />
                        </span>
                        <span className="market-value">{row.count}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}

              {editorialMetrics.reviewerLoad.length ? (
                <>
                  <h3 className="sub-h">Reviewer workload</h3>
                  <ol className="trend">
                    {editorialMetrics.reviewerLoad.map((reviewer, index) => (
                      <li key={reviewer.name}>
                        <span className="rank">{index + 1}</span>
                        <div>
                          <h3>{reviewer.name}</h3>
                          <span className="kicker muted">
                            {reviewer.approvals} approved · {reviewer.changeRequests} changes ·{" "}
                            {reviewer.rejections} rejected
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                </>
              ) : null}
            </section>
          )}
        </div>

        <aside className="sidebar">
          <section className="side-block">
            <h2 className="rule-heading">Readers by desk</h2>
            {desks.length ? (
              <ul className="dash-desks">
                {desks.map((desk) => (
                  <li key={desk.name}>
                    <span>{desk.name}</span>
                    <span className="dash-track">
                      <i style={{ width: `${(desk.readers / maxDesk) * 100}%` }} />
                    </span>
                    <span className="market-value">{desk.readers}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="side-note">No readers yet.</p>
            )}
          </section>

          {adminData && (
            <section className="side-block">
              <h2 className="rule-heading">Staff performance</h2>
              {adminData.staff.length ? (
                <ol className="trend">
                  {adminData.staff.map((member, index) => (
                    <li key={member.id}>
                      <span className="rank">{index + 1}</span>
                      <div>
                        <h3>{member.name}</h3>
                        <span className="kicker muted">
                          {member.role} · {member.published} published · {member.scheduled} scheduled ·{" "}
                          {member.readers} {member.readers === 1 ? "reader" : "readers"} · {member.views} views
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="side-note">No staff stories yet.</p>
              )}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
