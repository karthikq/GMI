import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { runSiteAudit, type CheckStatus, type HealthCheck } from "@/lib/siteHealth";

export const metadata: Metadata = { title: "Site health", robots: { index: false } };

const STATUS_LABEL: Record<CheckStatus, string> = {
  pass: "Passed",
  attention: "Needs attention",
  fail: "Failed",
  manual: "Manual review",
};

function CheckRow({ item }: { item: HealthCheck }) {
  return (
    <li className="health-check">
      <span className={`send-chip ${item.status}`}>{STATUS_LABEL[item.status]}</span>
      <div>
        <strong>{item.label}</strong>
        <p>{item.detail}</p>
        {item.href && (
          <Link href={item.href} className="more">
            Open →
          </Link>
        )}
      </div>
    </li>
  );
}

async function HealthContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>Site health</h1>
        <p className="form-note error" role="status">
          The site health dashboard is only available to admins.
        </p>
      </section>
    );
  }

  const health = await runSiteAudit();
  const ranAt = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(health.ranAt));

  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Site health</h1>
        <p className="dek">
          Measured checks against the live database and configuration — nothing here is a simulated
          score. Re-run by reloading the page.
        </p>
        <p className="side-note">Audit ran {ranAt}.</p>
      </header>
      {health.groups.map((group) => (
        <section key={group.id} className="health-group">
          <h2 className="rule-heading">{group.title}</h2>
          <ul className="health-list">
            {group.checks.map((item) => (
              <CheckRow key={item.id} item={item} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export default function SiteHealthPage() {
  return (
    <div className="interior single">
      <Suspense fallback={<PageSkeleton />}>
        <HealthContent />
      </Suspense>
    </div>
  );
}
