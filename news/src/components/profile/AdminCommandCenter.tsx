"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { refreshDiscoverySources, signOutUser } from "@/app/actions";
import AdsManagementForm from "@/components/admin/AdsManagementForm";
import AvatarImg from "@/components/AvatarImg";
import Modal from "@/components/Modal";
import type { BeatConfig, AuthorBeat } from "@/lib/authorBeats";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";
import { AUTHOR_BEATS } from "@/lib/authorBeats";
import { NEWSROOM_ROLE_DESCRIPTIONS, type Role } from "@/lib/roles";

type AdminTab = "command" | "approvals" | "authors" | "site" | "personal";
type Approval = {
  id: string;
  slug: string;
  title: string;
  dek: string;
  author: string;
  section: string;
  articleType: string;
  sourceType: "staff" | "rss" | "web-story";
  approvalStatus: "draft" | "pending" | "approved" | "changes_requested" | "published";
  reviewNote?: string;
  submittedAt?: string | null;
};
type ApprovalPreview = {
  id: string;
  title: string;
  dek: string;
  author: string;
  beat: string;
  sourceType: string;
  articleType: string;
  lead: string;
  body: string[];
};
type AuthorRow = {
  id: string;
  name: string;
  slug: string;
  role: string;
  beat: AuthorBeat;
  secondaryBeats: string[];
  beatConfig: BeatConfig;
  publishedCount: number;
};
type Overview = {
  generatedAt: string;
  kpis: {
    pendingApprovals: { count: number };
    publishedToday: { total: number; staff: number; rss: number; delta: { total: number } };
    activeAuthors: { count: number; delta: number };
    paidSubscribers: { count: number };
    revenue30d: { amount: number; transactions: number; delta: number; currency: string };
  };
  alerts: { total: number; overdueApprovals: number; failingRssFeeds: number };
  recentActivity: {
    actorName: string;
    action: string;
    targetType: string;
    targetId?: string;
    createdAt?: string | null;
  }[];
};
type Health = {
  checkedAt: string;
  rss: {
    enabledFeeds: number;
    healthyFeeds: number;
    failingFeeds: number;
    neverFetched: number;
    lastSyncAt: string | null;
    feeds: {
      id: string;
      name: string;
      enabled: boolean;
      status: "disabled" | "failing" | "healthy" | "pending";
      lastSyncedAt: string | null;
    }[];
  };
  cashfree: { configured: boolean; mode: "production" | "sandbox"; status: string };
  adsense: { configured: boolean; enabled: boolean; testMode: boolean; placementsConfigured: number; updatedAt: string | null };
};

const TABS: { id: AdminTab; label: string }[] = [
  { id: "command", label: "Command Center" },
  { id: "approvals", label: "Approvals" },
  { id: "authors", label: "Authors & Beats" },
  { id: "site", label: "Site & Revenue" },
  { id: "personal", label: "Personal Reading" },
];
const ROLE_OPTIONS = ["admin", "editor", "journalist"];
const SOURCE_LABELS: Record<Approval["sourceType"], string> = {
  staff: "Article",
  rss: "RSS",
  "web-story": "Web Story",
};
const BEAT_LABELS: Record<AuthorBeat, string> = {
  markets: "Markets",
  health: "Health & Science",
  sports: "Sports",
  "daily-news": "Daily News",
  politics: "Politics",
  technology: "Technology",
  entertainment: "Entertainment",
  general: "General",
};
const WIDGETS: { key: keyof BeatConfig; label: string }[] = [
  { key: "showEquitiesWatch", label: "Equities Watch" },
  { key: "showPolicyTracker", label: "Policy Tracker" },
  { key: "showSeriesHub", label: "Series Hub" },
  { key: "showCityDesks", label: "City Desks" },
];

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...init,
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "The request could not be completed.");
  return data;
}

function dateTime(value?: string | null) {
  if (!value) return "Not yet synced";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date)
    : "—";
}

function money(value: number, currency = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

function StatusLabel({
  status,
  label,
}: {
  status: "healthy" | "attention" | "failing" | "disabled" | "pending";
  label: string;
}) {
  const icon = status === "healthy" ? "✓" : status === "failing" ? "!" : status === "disabled" ? "–" : "•";
  return (
    <span className={`profile-status profile-status-${status}`}>
      <span aria-hidden="true">{icon}</span>
      {label}
    </span>
  );
}

function CommandHero({
  name,
  role,
  bio,
  initials,
  image,
  avatarSeed,
  avatarStyle,
}: {
  name: string;
  role: Role;
  bio?: string;
  initials: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
}) {
  const [failedImage, setFailedImage] = useState<string>();
  const roleLabel = role === "admin"
    ? "Administrator"
    : NEWSROOM_ROLE_DESCRIPTIONS[role as "editor" | "journalist"]?.title ?? "Editor";
  return (
    <header className="profile-command-hero">
      <div className="profile-command-avatar">
        {avatarSeed ? (
          <AvatarImg
            src={image}
            name={name}
            avatarSeed={avatarSeed}
            avatarStyle={avatarStyle}
            size={84}
            className="user-avatar--square"
            alt=""
          />
        ) : image && failedImage !== image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" onError={() => setFailedImage(image)} />
        ) : <span aria-hidden="true">{initials}</span>}
      </div>
      <div className="profile-command-identity">
        <p className="profile-command-eyebrow">ADMIN PROFILE <span className="profile-role-pill">{roleLabel}</span></p>
        <h1>{name}</h1>
        {bio && <p className="profile-command-bio">{bio}</p>}
      </div>
      <div className="profile-command-hero-actions">
        <Link href="/write" className="profile-command-primary">＋ Write a story</Link>
        <Link href="/profile/edit" className="profile-command-secondary">Account settings</Link>
      </div>
      <nav className="profile-view-switch" aria-label="Profile view">
        <span aria-current="page">Admin View</span>
        <Link href="/profile?view=reader">Reader View</Link>
      </nav>
    </header>
  );
}

function EditorCommandCenter({
  name,
  role,
  bio,
  initials,
  image,
  avatarSeed,
  avatarStyle,
  initialTab,
  pendingApprovals,
  personalReading,
}: {
  name: string;
  role: Role;
  bio?: string;
  initials: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  initialTab: "command" | "approvals" | "personal";
  pendingApprovals: number;
  personalReading?: ReactNode;
}) {
  const [tab, setTab] = useState(initialTab);
  return (
    <div className="profile-command-center">
      <CommandHero name={name} role={role} bio={bio} initials={initials} image={image} avatarSeed={avatarSeed} avatarStyle={avatarStyle} />
      <nav className="profile-command-tabs" aria-label="Newsroom sections">
        {[
          ["command", "Command Center"],
          ["approvals", "Approvals"],
          ["personal", "Personal Reading"],
        ].map(([id, label]) => (
          <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id as typeof tab)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === "personal" ? personalReading : (
        <section className="profile-editor-command">
          {tab === "command" ? (
            <>
              <div>
                <p className="profile-command-eyebrow">EDITORIAL WORKSPACE</p>
                <h2>Welcome back, {name.split(/\s+/)[0]}.</h2>
                <p>Review submissions, continue your stories, and keep up with the newsroom.</p>
              </div>
              <div className="profile-editor-links">
                <Link href="/newsroom/approvals">
                  <strong>{pendingApprovals.toLocaleString("en-IN")}</strong>
                  <span>Content approvals</span>
                </Link>
                <Link href="/profile/submissions"><strong>My submissions</strong><span>Drafts and review feedback</span></Link>
                <Link href="/analytics"><strong>Article analytics</strong><span>Readership for your work</span></Link>
              </div>
              <Link href="/write" className="profile-command-primary">＋ Write a story</Link>
            </>
          ) : (
            <>
              <p className="profile-command-eyebrow">EDITORIAL WORKFLOW</p>
              <h2>Review newsroom submissions</h2>
              <p>Your existing desk-scoped approval workspace remains the source of truth for editorial decisions.</p>
              <Link href="/newsroom/approvals" className="profile-command-primary">Open approvals ({pendingApprovals}) →</Link>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  detail,
  onClick,
}: {
  label: string;
  value: string;
  detail?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="profile-kpi" onClick={onClick}>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </button>
  );
}

function AdminNewsroomTable({
  approvals,
  approvalPending,
  onApprove,
  onChanges,
  onPreview,
}: {
  approvals: Approval[];
  approvalPending: boolean;
  onApprove: (row: Approval) => void;
  onChanges: (row: Approval) => void;
  onPreview: (row: Approval) => void;
}) {
  const rows = approvals.filter((item) => item.approvalStatus === "pending" || item.approvalStatus === "draft").slice(0, 8);
  if (!rows.length) return <p className="profile-empty-note">No pending approvals or drafts.</p>;
  return (
    <div className="profile-admin-table-scroll">
      <table className="profile-admin-table">
        <thead><tr><th>Title</th><th>Author</th><th>Beat</th><th>Type</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td><strong>{row.title}</strong><small>{row.dek}</small></td>
              <td>{row.author || "—"}</td>
              <td><span className="profile-beat-pill">{row.section || "General"}</span></td>
              <td>{SOURCE_LABELS[row.sourceType]}</td>
              <td><StatusLabel status={row.approvalStatus === "pending" ? "attention" : "pending"} label={row.approvalStatus === "pending" ? "Pending" : "Draft"} /></td>
              <td className="profile-row-actions">
                <button type="button" onClick={() => onPreview(row)}>Preview</button>
                {row.approvalStatus === "pending" && (
                  <>
                    <button type="button" disabled={approvalPending} onClick={() => onApprove(row)}>Approve</button>
                    <button type="button" onClick={() => onChanges(row)}>Changes</button>
                  </>
                )}
                {row.approvalStatus === "draft" && <Link href={`/article/${encodeURIComponent(row.slug)}/edit`}>Edit</Link>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecentActivity({ items }: { items: Overview["recentActivity"] }) {
  if (!items.length) return <p className="profile-admin-muted">No recent admin actions recorded.</p>;
  return (
    <ol className="profile-activity-list">
      {items.map((item, index) => (
        <li key={`${item.targetId ?? item.targetType}-${item.createdAt ?? index}`}>
          <span className="profile-activity-icon" aria-hidden="true">•</span>
          <div>
            <strong>{item.actorName}</strong>
            <p>{item.action.replace(/[._]/g, " ")}{item.targetType ? ` · ${item.targetType}` : ""}</p>
            <time>{dateTime(item.createdAt)}</time>
          </div>
        </li>
      ))}
    </ol>
  );
}

function CommandPanel({
  overview,
  health,
  authors,
  approvals,
  loading,
  approvalError,
  approvalPending,
  onTab,
  onApprove,
  onChanges,
  onPreview,
}: {
  overview: Overview | null;
  health: Health | null;
  authors: AuthorRow[];
  approvals: Approval[];
  loading: boolean;
  approvalError: string;
  approvalPending: boolean;
  onTab: (tab: AdminTab) => void;
  onApprove: (row: Approval) => void;
  onChanges: (row: Approval) => void;
  onPreview: (row: Approval) => void;
}) {
  return (
    <div className="profile-command-layout">
      <div className="profile-command-main-zone">
        <section className="profile-admin-panel">
          <div className="profile-panel-heading">
            <div><p className="profile-command-eyebrow">EDITORIAL WORKFLOW</p><h2>Pending approvals &amp; drafts</h2></div>
            <button type="button" className="profile-text-link" onClick={() => onTab("approvals")}>View queue →</button>
          </div>
          {approvalError ? <p className="profile-admin-error" role="alert">{approvalError}</p> : loading ? (
            <p className="profile-admin-muted">Loading approvals…</p>
          ) : approvals.length ? (
            <AdminNewsroomTable approvals={approvals} approvalPending={approvalPending} onApprove={onApprove} onChanges={onChanges} onPreview={onPreview} />
          ) : <p className="profile-empty-note">No pending approvals or drafts.</p>}
        </section>
        <section className="profile-admin-panel">
          <div className="profile-panel-heading">
            <div><p className="profile-command-eyebrow">PEOPLE &amp; COVERAGE</p><h2>Team &amp; Beat Roster</h2></div>
            <button type="button" className="profile-text-link" onClick={() => onTab("authors")}>Manage authors →</button>
          </div>
          <div className="profile-roster-summary">
            <strong>{authors.length.toLocaleString("en-IN")}</strong>
            <span>active newsroom contributors</span>
            <div>{[...new Set(authors.map((author) => author.beat))].map((beat) => <span className="profile-beat-pill" key={beat}>{BEAT_LABELS[beat]}</span>)}</div>
          </div>
        </section>
      </div>
      <aside className="profile-command-rail">
        <section className="profile-admin-panel">
          <div className="profile-panel-heading"><div><p className="profile-command-eyebrow">SYSTEM STATUS</p><h2>Platform health</h2></div></div>
          {!health ? <p className="profile-admin-muted">Loading health checks…</p> : (
            <div className="profile-health-list">
              <button type="button" onClick={() => onTab("site")}>
                <span>RSS Sync</span>
                <StatusLabel status={health.rss.failingFeeds ? "failing" : health.rss.enabledFeeds ? "healthy" : "pending"} label={health.rss.failingFeeds ? `${health.rss.failingFeeds} failing` : `${health.rss.healthyFeeds}/${health.rss.enabledFeeds} healthy`} />
              </button>
              <button type="button" onClick={() => onTab("site")}>
                <span>Cashfree subscriptions</span>
                <StatusLabel
                  status={health.cashfree.status === "healthy" ? "healthy" : health.cashfree.status === "not_configured" ? "disabled" : "attention"}
                  label={health.cashfree.status.replace(/_/g, " ")}
                />
              </button>
              <button type="button" onClick={() => onTab("site")}>
                <span>Google AdSense slots</span>
                <StatusLabel status={health.adsense.enabled ? "healthy" : health.adsense.configured ? "attention" : "disabled"} label={health.adsense.enabled ? "Enabled" : health.adsense.configured ? "Configured · off" : "Not configured"} />
              </button>
            </div>
          )}
          <button type="button" className="profile-text-link" onClick={() => onTab("site")}>Site &amp; Revenue →</button>
        </section>
        <section className="profile-admin-panel">
          <div className="profile-panel-heading"><div><p className="profile-command-eyebrow">AUDIT TRAIL</p><h2>Recent admin activity</h2></div></div>
          <RecentActivity items={overview?.recentActivity ?? []} />
        </section>
        <section className="profile-admin-panel">
          <div className="profile-panel-heading"><div><p className="profile-command-eyebrow">ACCOUNT</p><h2>Account &amp; security</h2></div></div>
          <nav className="profile-admin-links" aria-label="Account and security">
            <Link href="/profile/edit">Edit profile</Link>
            <Link href="/profile/security">Account &amp; security</Link>
            <Link href="/profile/notifications">Notifications</Link>
            <Link href="/subscribe">Subscription</Link>
            <Link href="/profile/billing">Billing history</Link>
            <form action={signOutUser}><button type="submit">Sign out</button></form>
          </nav>
        </section>
        <section className="profile-admin-panel">
          <div className="profile-panel-heading"><div><p className="profile-command-eyebrow">SHORTCUTS</p><h2>Your newsroom</h2></div></div>
          <nav className="profile-admin-links" aria-label="Newsroom shortcuts">
            <button type="button" onClick={() => onTab("approvals")}>Content approvals <b>{overview?.kpis.pendingApprovals.count ?? "—"}</b></button>
            <button type="button" onClick={() => onTab("authors")}>Authors &amp; Beats <b>{authors.length || "—"}</b></button>
            <Link href="/write">Write a story</Link>
            <Link href="/analytics">Article analytics</Link>
          </nav>
        </section>
      </aside>
    </div>
  );
}

function ApprovalsPanel({
  approvals,
  loading,
  error,
  approvalPending,
  reload,
  onApprove,
  onChanges,
  onPreview,
}: {
  approvals: Approval[];
  loading: boolean;
  error: string;
  approvalPending: boolean;
  reload: () => void;
  onApprove: (row: Approval) => void;
  onChanges: (row: Approval) => void;
  onPreview: (row: Approval) => void;
}) {
  const [search, setSearch] = useState("");
  const [beat, setBeat] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [bulkMessage, setBulkMessage] = useState("");
  const visible = useMemo(() => approvals.filter((row) =>
    (!search || `${row.title} ${row.author} ${row.dek}`.toLowerCase().includes(search.toLowerCase())) &&
    (!beat || row.section === beat) &&
    (!source || row.sourceType === source) &&
    (status === "all" || row.approvalStatus === status),
  ), [approvals, search, beat, source, status]);
  const selectable = visible.filter((row) => row.approvalStatus === "pending").map((row) => row.id);

  async function bulkApprove() {
    setBulkBusy(true);
    setBulkError("");
    setBulkMessage("");
    try {
      const result = await apiJson<{ approved: number; failed: number; auditFailures: number }>("/api/admin/approvals/bulk-approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ articleIds: selected }),
      });
      setSelected([]);
      if (result.failed || result.auditFailures) setBulkError(`${result.approved} approved; ${result.failed} failed and ${result.auditFailures} audit records could not be saved.`);
      else setBulkMessage(`${result.approved} ${result.approved === 1 ? "story" : "stories"} approved.`);
      reload();
    } catch (reason) {
      setBulkError(reason instanceof Error ? reason.message : "Bulk approval failed.");
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <section className="profile-admin-panel">
      <div className="profile-panel-heading">
        <div><p className="profile-command-eyebrow">EDITORIAL WORKFLOW</p><h2>Approval queue</h2></div>
        <button type="button" className="profile-command-secondary" onClick={reload}>Refresh</button>
      </div>
      <div className="profile-approval-filters">
        <label><span className="sr-only">Search approvals</span><input type="search" placeholder="Search title or author" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <label><span className="sr-only">Filter by beat</span><select value={beat} onChange={(event) => setBeat(event.target.value)}><option value="">All beats</option>{AUTHOR_BEATS.map((value) => <option key={value} value={value}>{BEAT_LABELS[value]}</option>)}</select></label>
        <label><span className="sr-only">Filter by source</span><select value={source} onChange={(event) => setSource(event.target.value)}><option value="">All sources</option><option value="staff">Article</option><option value="web-story">Web Story</option><option value="rss">RSS</option></select></label>
        <label><span className="sr-only">Filter by status</span><select value={status} onChange={(event) => setStatus(event.target.value)}>{["all", "pending", "draft", "changes_requested", "published"].map((value) => <option key={value} value={value}>{value === "all" ? "All statuses" : value.replace(/_/g, " ")}</option>)}</select></label>
      </div>
      <div className="profile-bulk-bar">
        <label><input type="checkbox" checked={selectable.length > 0 && selectable.every((id) => selected.includes(id))} onChange={(event) => setSelected(event.target.checked ? selectable : [])} /> Select pending</label>
        <button type="button" className="profile-command-primary" disabled={!selected.length || bulkBusy || approvalPending} onClick={() => void bulkApprove()}>{bulkBusy ? "Approving…" : `Bulk approve${selected.length ? ` (${selected.length})` : ""}`}</button>
      </div>
      {error && <p className="profile-admin-error" role="alert">{error}</p>}
      {bulkError && <p className="profile-admin-error" role="alert">{bulkError}</p>}
      {bulkMessage && <p className="profile-success" role="status">{bulkMessage}</p>}
      {loading ? <p className="profile-admin-muted">Loading approval queue…</p> : visible.length ? (
        <div className="profile-admin-table-scroll">
          <table className="profile-admin-table">
            <thead><tr><th>Select</th><th>Title</th><th>Author</th><th>Beat</th><th>Type</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{visible.map((row) => (
              <tr key={row.id}>
                <td>{row.approvalStatus === "pending" ? <input type="checkbox" aria-label={`Select ${row.title}`} checked={selected.includes(row.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id))} /> : "—"}</td>
                <td><strong>{row.title}</strong><small>{row.dek}</small></td>
                <td>{row.author || "—"}</td>
                <td><span className="profile-beat-pill">{row.section || "General"}</span></td>
                <td>{SOURCE_LABELS[row.sourceType]}</td>
                <td><StatusLabel status={row.approvalStatus === "pending" ? "attention" : row.approvalStatus === "published" ? "healthy" : "pending"} label={row.approvalStatus.replace(/_/g, " ")} /></td>
                <td className="profile-row-actions">
                  <button type="button" onClick={() => onPreview(row)}>Preview</button>
                  {row.approvalStatus === "pending" && <><button type="button" disabled={approvalPending} onClick={() => onApprove(row)}>Approve</button><button type="button" onClick={() => onChanges(row)}>Request changes</button></>}
                  {row.approvalStatus === "draft" && <Link href={`/article/${encodeURIComponent(row.slug)}/edit`}>Edit</Link>}
                  {row.reviewNote && <span title={row.reviewNote} className="profile-inline-note">{row.reviewNote}</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="profile-empty-note">No stories match these filters.</p>}
    </section>
  );
}

function AuthorsPanel({
  authors,
  onUpdate,
  onInvite,
}: {
  authors: AuthorRow[];
  onUpdate: (id: string, patch: Partial<Pick<AuthorRow, "role" | "beat" | "beatConfig">>) => Promise<void>;
  onInvite: () => void;
}) {
  const [selectedId, setSelectedId] = useState(authors[0]?.id ?? "");
  const [copyMessage, setCopyMessage] = useState("");
  const selected = authors.find((author) => author.id === selectedId) ?? authors[0];
  const json = selected ? JSON.stringify({ authorId: selected.id, beat: selected.beat, beatConfig: selected.beatConfig }, null, 2) : "{}";
  return (
    <section className="profile-admin-panel">
      <div className="profile-panel-heading">
        <div><p className="profile-command-eyebrow">PEOPLE &amp; COVERAGE</p><h2>Authors &amp; Beats</h2></div>
        <button type="button" className="profile-command-primary" onClick={onInvite}>Invite author</button>
      </div>
      {!authors.length ? <p className="profile-admin-muted">No active authors found.</p> : (
        <div className="profile-admin-table-scroll">
          <table className="profile-admin-table profile-author-table">
            <thead><tr><th>Author</th><th>Role</th><th>Primary beat</th><th>Published</th><th>Public widgets</th></tr></thead>
            <tbody>{authors.map((author) => (
              <tr key={author.id} onClick={() => setSelectedId(author.id)} className={selected?.id === author.id ? "selected" : ""}>
                <td><Link href={`/author/${encodeURIComponent(author.slug)}`} onClick={(event) => event.stopPropagation()}>{author.name}</Link><small><button type="button" className="profile-text-link" onClick={(event) => { event.stopPropagation(); setSelectedId(author.id); }}>Beat config JSON</button></small></td>
                <td><select aria-label={`Role for ${author.name}`} value={author.role} onChange={(event) => void onUpdate(author.id, { role: event.target.value })}>{ROLE_OPTIONS.map((role) => <option key={role} value={role}>{role}</option>)}</select></td>
                <td><select aria-label={`Primary beat for ${author.name}`} value={author.beat} onChange={(event) => void onUpdate(author.id, { beat: event.target.value as AuthorBeat })}>{AUTHOR_BEATS.map((beat) => <option key={beat} value={beat}>{BEAT_LABELS[beat]}</option>)}</select>{author.secondaryBeats.length > 0 && <small>{author.secondaryBeats.map((beat) => BEAT_LABELS[beat as AuthorBeat] ?? beat).join(" · ")}</small>}</td>
                <td className="profile-numeric">{author.publishedCount.toLocaleString("en-IN")}</td>
                <td><div className="profile-widget-toggles">{WIDGETS.map((widget) => <label key={widget.key}><input type="checkbox" aria-label={`${widget.label} for ${author.name}`} checked={author.beatConfig[widget.key]} onChange={(event) => void onUpdate(author.id, { beatConfig: { ...author.beatConfig, [widget.key]: event.target.checked } })} /><span>{widget.label}</span></label>)}</div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <details className="profile-beat-json" open={Boolean(selected)}>
        <summary>Live MongoDB beatConfig preview{selected ? ` · ${selected.name}` : ""}</summary>
        <pre>{json}</pre>
        <button type="button" className="profile-command-secondary" onClick={() => {
          void navigator.clipboard.writeText(json).then(() => {
            setCopyMessage("Copied JSON.");
            window.setTimeout(() => setCopyMessage(""), 2000);
          }).catch(() => setCopyMessage("Could not copy JSON. Select and copy it manually."));
        }}>Copy JSON</button>
        {copyMessage && <span role="status" className="profile-copy-status">{copyMessage}</span>}
      </details>
    </section>
  );
}

function CashfreeDiagnostic({ cashfree }: { cashfree: Health["cashfree"] }) {
  const label = cashfree.status === "healthy"
    ? "Healthy"
    : cashfree.status === "profile_inactive"
      ? "Profile inactive"
      : cashfree.status.replace(/_/g, " ");
  const status = cashfree.status === "healthy" ? "healthy" : cashfree.status === "not_configured" ? "disabled" : "attention";
  return (
    <section className="profile-admin-panel">
      <div className="profile-panel-heading"><div><p className="profile-command-eyebrow">PAYMENTS</p><h2>Cashfree diagnostics</h2></div><StatusLabel status={status} label={label} /></div>
      <dl className="profile-health-details">
        <div><dt>Environment</dt><dd>{cashfree.mode}</dd></div>
        <div><dt>Server credentials</dt><dd>{cashfree.configured ? "Configured (values hidden)" : "Not configured"}</dd></div>
        <div><dt>Subscription plan check</dt><dd>{label}</dd></div>
      </dl>
      {cashfree.status === "profile_inactive" && <p className="profile-admin-error" role="status">Cashfree returned profile_inactive for POST /plans. Complete account activation in Cashfree before retrying subscriptions.</p>}
      <h3 className="profile-checklist-title">Troubleshooting checklist</h3>
      <ul className="profile-checklist">
        <li><StatusLabel status={cashfree.status === "profile_inactive" ? "attention" : "healthy"} label="Complete Cashfree KYC / activate the merchant profile" /></li>
        <li><StatusLabel status={cashfree.status === "healthy" ? "healthy" : "attention"} label="Enable recurring subscriptions for the merchant account" /></li>
        <li><StatusLabel status={cashfree.mode === "production" && cashfree.configured ? "healthy" : "attention"} label="Confirm production credentials and restart the server after changes" /></li>
        <li><StatusLabel status="pending" label="Verify Cashfree webhook delivery and signature checks" /></li>
      </ul>
      <p className="profile-admin-muted">Secret keys are never displayed in this diagnostic.</p>
    </section>
  );
}

function SiteRevenuePanel({
  health,
  healthError,
  loading,
  refreshHealth,
}: {
  health: Health | null;
  healthError: string;
  loading: boolean;
  refreshHealth: () => void;
}) {
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [syncError, setSyncError] = useState("");
  const [adsConfig, setAdsConfig] = useState<import("@/lib/adConfig").AdsConfig | null>(null);
  const [adsError, setAdsError] = useState("");
  useEffect(() => {
    apiJson<{ config: import("@/lib/adConfig").AdsConfig }>("/api/admin/ads")
      .then((result) => setAdsConfig(result.config))
      .catch((reason: unknown) => setAdsError(reason instanceof Error ? reason.message : "Could not load AdSense settings."));
  }, []);

  async function syncAll() {
    setSyncing(true);
    setSyncMessage("");
    setSyncError("");
    try {
      const result = await refreshDiscoverySources();
      if ("error" in result) throw new Error(result.error);
      setSyncMessage(`Checked ${result.summary.checkedSources} feeds; ${result.summary.results.filter((item) => !item.ok).length} need attention.`);
      refreshHealth();
    } catch (reason) {
      setSyncError(reason instanceof Error ? reason.message : "RSS sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="profile-site-panel">
      {healthError && <p className="profile-admin-error" role="alert">{healthError}</p>}
      {!health && loading
        ? <section className="profile-admin-panel"><p className="profile-admin-muted">Checking Cashfree subscription status…</p></section>
        : <CashfreeDiagnostic cashfree={health?.cashfree ?? { configured: false, mode: "sandbox", status: "unavailable" }} />}
      <section className="profile-admin-panel">
        <div className="profile-panel-heading"><div><p className="profile-command-eyebrow">ADVERTISING</p><h2>Google AdSense slots</h2></div>{health && <StatusLabel status={health.adsense.enabled ? "healthy" : health.adsense.configured ? "attention" : "disabled"} label={health.adsense.enabled ? "Live serving enabled" : health.adsense.configured ? "Configured · not serving" : "Not configured"} />}</div>
        {adsError ? <p className="profile-admin-error" role="alert">{adsError}</p> : adsConfig ? <AdsManagementForm initial={adsConfig} /> : <p className="profile-admin-muted">Loading existing ad configuration…</p>}
      </section>
      <section className="profile-admin-panel">
        <div className="profile-panel-heading">
          <div><p className="profile-command-eyebrow">CONTENT PIPELINE</p><h2>RSS feed controls</h2></div>
          <button type="button" className="profile-command-primary" onClick={() => void syncAll()} disabled={syncing || loading}>{syncing ? <><span className="profile-spin" aria-hidden="true" /> Syncing…</> : "Sync all feeds"}</button>
        </div>
        {syncMessage && <p className="profile-success" role="status">{syncMessage}</p>}
        {syncError && <p className="profile-admin-error" role="alert">{syncError}</p>}
        {!health && loading ? <p className="profile-admin-muted">Loading feed status…</p> : !health?.rss.feeds.length ? <p className="profile-empty-note">No RSS feeds are configured.</p> : (
          <div className="profile-admin-table-scroll"><table className="profile-admin-table">
            <thead><tr><th>Feed</th><th>Health</th><th>Last synced</th></tr></thead>
            <tbody>{health.rss.feeds.map((feed) => <tr key={feed.id}>
              <td>{feed.name}</td>
              <td><StatusLabel status={feed.status === "healthy" ? "healthy" : feed.status === "failing" ? "failing" : feed.status === "disabled" ? "disabled" : "pending"} label={feed.status} /></td>
              <td>{dateTime(feed.lastSyncedAt)}</td>
            </tr>)}</tbody>
          </table></div>
        )}
        {health?.rss.lastSyncAt && <p className="profile-admin-muted">Most recent feed check: {dateTime(health.rss.lastSyncAt)}</p>}
      </section>
    </div>
  );
}

function InviteAuthorModal({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("journalist");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await apiJson("/api/admin/authors/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role }),
      });
      setMessage("Invitation sent.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send invitation.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal label="Invite an author" onClose={onClose} panelClassName="profile-invite-modal">
      <form className="profile-invite-form" onSubmit={submit}>
        <p className="profile-command-eyebrow">NEWSROOM</p>
        <h2>Invite an author</h2>
        <label>Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label>Role<select value={role} onChange={(event) => setRole(event.target.value)}><option value="journalist">Journalist</option><option value="editor">Editor</option></select></label>
        {message && <p className="profile-success" role="status">{message}</p>}
        {error && <p className="profile-admin-error" role="alert">{error}</p>}
        <div className="profile-modal-actions"><button type="button" className="profile-command-secondary" onClick={onClose}>Close</button><button className="profile-command-primary" type="submit" disabled={saving}>{saving ? "Sending…" : "Send invitation"}</button></div>
      </form>
    </Modal>
  );
}

export default function AdminCommandCenter({
  name,
  role,
  bio,
  initials,
  image,
  avatarSeed,
  avatarStyle,
  initialTab,
  personalReading,
  editorPendingApprovals = 0,
}: {
  name: string;
  role: Role;
  bio?: string;
  initials: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  initialTab: AdminTab;
  personalReading?: ReactNode;
  editorPendingApprovals?: number;
}) {
  if (role !== "admin") {
    const editorTab = initialTab === "personal" ? "personal" : initialTab === "approvals" ? "approvals" : "command";
    return <EditorCommandCenter name={name} role={role} bio={bio} initials={initials} image={image} avatarSeed={avatarSeed} avatarStyle={avatarStyle} initialTab={editorTab} pendingApprovals={editorPendingApprovals} personalReading={personalReading} />;
  }
  return <AdminCommandCenterView name={name} role={role} bio={bio} initials={initials} image={image} avatarSeed={avatarSeed} avatarStyle={avatarStyle} personalReading={personalReading} />;
}

function AdminCommandCenterView({
  name,
  role,
  bio,
  initials,
  image,
  avatarSeed,
  avatarStyle,
  personalReading,
}: {
  name: string;
  role: Role;
  bio?: string;
  initials: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  personalReading?: ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("adminTab");
  const tab: AdminTab = requestedTab === "approvals" || requestedTab === "authors" || requestedTab === "site" || requestedTab === "personal"
    ? requestedTab
    : "command";
  const [overview, setOverview] = useState<Overview | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [authors, setAuthors] = useState<AuthorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [healthError, setHealthError] = useState("");
  const [approvalError, setApprovalError] = useState("");
  const [pageError, setPageError] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [requestRow, setRequestRow] = useState<Approval | null>(null);
  const [requestNote, setRequestNote] = useState("");
  const [requestError, setRequestError] = useState("");
  const [requestBusy, setRequestBusy] = useState(false);
  const [previewRow, setPreviewRow] = useState<Approval | null>(null);
  const [preview, setPreview] = useState<ApprovalPreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [undoMessage, setUndoMessage] = useState("");
  const [undoAvailable, setUndoAvailable] = useState(false);
  const [approveBusy, setApproveBusy] = useState(false);
  const approveTimer = useRef<number | null>(null);
  const undoId = useRef<string | null>(null);

  useEffect(() => () => {
    if (approveTimer.current) window.clearTimeout(approveTimer.current);
  }, []);

  async function loadOverview() {
    try {
      setOverview(await apiJson<Overview>("/api/admin/overview"));
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : "Couldn't load newsroom overview.");
    }
  }
  async function loadApprovals() {
    setApprovalError("");
    try {
      const result = await apiJson<{ approvals: Approval[] }>("/api/admin/approvals?page=1&pageSize=100&status=all");
      setApprovals(result.approvals);
    } catch (reason) {
      setApprovalError(reason instanceof Error ? reason.message : "Couldn't load approvals.");
    }
  }
  async function loadAuthors() {
    try {
      const result = await apiJson<{ authors: AuthorRow[] }>("/api/admin/authors?page=1&pageSize=100");
      setAuthors(result.authors);
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : "Couldn't load authors.");
    }
  }
  async function loadHealth() {
    setHealthError("");
    try {
      setHealth(await apiJson<Health>("/api/admin/platform-health"));
    } catch (reason) {
      setHealthError(reason instanceof Error ? reason.message : "Couldn't load platform health.");
    }
  }
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void Promise.all([loadOverview(), loadApprovals(), loadAuthors(), loadHealth()])
        .finally(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function selectTab(next: AdminTab) {
    const qs = next === "command" ? "" : `&adminTab=${next}`;
    router.replace(`/profile?view=admin${qs}`, { scroll: false });
  }

  function completeApproval(row: Approval) {
    setApproveBusy(true);
    setUndoMessage("");
    void apiJson(`/api/admin/approvals/${encodeURIComponent(row.id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    }).then(async () => {
      setUndoMessage(`Approved “${row.title}”.`);
      await Promise.all([loadApprovals(), loadOverview()]);
    }).catch((reason: unknown) => {
      setApprovalError(reason instanceof Error ? reason.message : "Approval failed.");
    }).finally(() => setApproveBusy(false));
  }
  function approveWithUndo(row: Approval) {
    if (approveTimer.current) window.clearTimeout(approveTimer.current);
    undoId.current = row.id;
    setApproveBusy(true);
    setUndoAvailable(true);
    setUndoMessage(`Approval for “${row.title}” will be applied in 5 seconds.`);
    approveTimer.current = window.setTimeout(() => {
      approveTimer.current = null;
      undoId.current = null;
      setUndoAvailable(false);
      setUndoMessage("");
      completeApproval(row);
    }, 5000);
  }
  function undoApproval() {
    if (!approveTimer.current || !undoId.current) return;
    window.clearTimeout(approveTimer.current);
    approveTimer.current = null;
    undoId.current = null;
    setUndoAvailable(false);
    setApproveBusy(false);
    setUndoMessage("Approval cancelled.");
  }
  async function requestChanges() {
    if (!requestRow) return;
    setRequestBusy(true);
    setRequestError("");
    try {
      await apiJson(`/api/admin/approvals/${encodeURIComponent(requestRow.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "request_changes", reviewNote: requestNote }),
      });
      setRequestRow(null);
      setRequestNote("");
      setUndoMessage("Changes requested. The author has been notified.");
      await Promise.all([loadApprovals(), loadOverview()]);
    } catch (reason) {
      setRequestError(reason instanceof Error ? reason.message : "Couldn't request changes.");
    } finally {
      setRequestBusy(false);
    }
  }
  async function openPreview(row: Approval) {
    setPreviewRow(row);
    setPreview(null);
    setPreviewError("");
    try {
      const result = await apiJson<{ article: ApprovalPreview }>(`/api/admin/approvals/${encodeURIComponent(row.id)}`);
      setPreview(result.article);
    } catch (reason) {
      setPreviewError(reason instanceof Error ? reason.message : "Couldn't load story preview.");
    }
  }
  async function updateAuthor(id: string, patch: Partial<Pick<AuthorRow, "role" | "beat" | "beatConfig">>) {
    try {
      await apiJson(`/api/admin/authors/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      await loadAuthors();
      await loadOverview();
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : "Couldn't update author.");
    }
  }

  const pending = overview?.kpis.pendingApprovals.count;
  const tabList = TABS;
  const selectedTab = tabList.find((item) => item.id === tab)?.label ?? "Command Center";
  return (
    <div className="profile-command-center">
      <CommandHero name={name} role={role} bio={bio} initials={initials} image={image} avatarSeed={avatarSeed} avatarStyle={avatarStyle} />
      <div className="profile-kpi-row" aria-label="Newsroom key performance indicators">
        <Kpi label="Pending approvals" value={pending?.toLocaleString("en-IN") ?? "—"} detail="Open approvals" onClick={() => selectTab("approvals")} />
        <Kpi label="Published today" value={overview?.kpis.publishedToday.total.toLocaleString("en-IN") ?? "—"} detail={overview ? `Staff ${overview.kpis.publishedToday.staff} · RSS ${overview.kpis.publishedToday.rss} · Δ ${overview.kpis.publishedToday.delta.total >= 0 ? "+" : ""}${overview.kpis.publishedToday.delta.total} vs yesterday` : "Staff and RSS"} onClick={() => selectTab("approvals")} />
        <Kpi label="Active authors" value={overview?.kpis.activeAuthors.count.toLocaleString("en-IN") ?? "—"} detail={overview ? `${overview.kpis.activeAuthors.delta >= 0 ? "+" : ""}${overview.kpis.activeAuthors.delta} new · 7d` : "This period"} onClick={() => selectTab("authors")} />
        <Kpi label="Paid subscribers" value={overview?.kpis.paidSubscribers.count.toLocaleString("en-IN") ?? "—"} detail="Current active plans" onClick={() => selectTab("site")} />
        <Kpi label="Revenue · 30 days" value={overview ? money(overview.kpis.revenue30d.amount) : "—"} detail={overview ? `Δ ${money(overview.kpis.revenue30d.delta)} vs prior 30d · ${overview.alerts.total ? `⚠ ${overview.alerts.total} active alerts` : "✓ No active alerts"}` : "Revenue and alerts"} onClick={() => selectTab("site")} />
      </div>
      <nav className="profile-command-tabs" aria-label="Newsroom command center">
        {tabList.map((item) => (
          <button type="button" key={item.id} aria-current={tab === item.id ? "page" : undefined} onClick={() => selectTab(item.id)}>{item.label}</button>
        ))}
      </nav>
      {pageError && <p className="profile-admin-error" role="alert">{pageError}</p>}
      {undoMessage && (
        <div className="profile-undo-toast" role="status">
          <span>{undoMessage}</span>
          {undoAvailable && <button type="button" onClick={undoApproval}>Undo</button>}
        </div>
      )}
      {tab === "command" && (
        <CommandPanel overview={overview} health={health} authors={authors} approvals={approvals} loading={loading} approvalError={approvalError} approvalPending={approveBusy} onTab={selectTab} onApprove={approveWithUndo} onChanges={setRequestRow} onPreview={(row) => void openPreview(row)} />
      )}
      {tab === "approvals" && (
        <ApprovalsPanel approvals={approvals} loading={loading} error={approvalError} approvalPending={approveBusy} reload={() => void loadApprovals()} onApprove={approveWithUndo} onChanges={setRequestRow} onPreview={(row) => void openPreview(row)} />
      )}
      {tab === "authors" && <AuthorsPanel authors={authors} onUpdate={updateAuthor} onInvite={() => setInviteOpen(true)} />}
      {tab === "site" && <SiteRevenuePanel health={health} healthError={healthError} loading={loading} refreshHealth={() => void loadHealth()} />}
      {tab === "personal" && (personalReading ?? <p className="profile-empty-note">Personal reading is unavailable right now.</p>)}
      {inviteOpen && <InviteAuthorModal onClose={() => setInviteOpen(false)} />}
      {requestRow && (
        <Modal label="Request changes to story" onClose={() => { setRequestRow(null); setRequestError(""); }}>
          <form className="profile-request-form" onSubmit={(event) => { event.preventDefault(); void requestChanges(); }}>
            <p className="profile-command-eyebrow">EDITORIAL REVIEW</p>
            <h2>Request changes</h2>
            <p className="profile-admin-muted">{requestRow.title}</p>
            <label>Feedback for the author
              <textarea required minLength={10} maxLength={2000} rows={5} value={requestNote} onChange={(event) => setRequestNote(event.target.value)} placeholder="Be specific about what needs revision." />
            </label>
            {requestError && <p className="profile-admin-error" role="alert">{requestError}</p>}
            <div className="profile-modal-actions"><button type="button" className="profile-command-secondary" onClick={() => setRequestRow(null)}>Cancel</button><button type="submit" className="profile-command-primary" disabled={requestBusy || requestNote.trim().length < 10}>{requestBusy ? "Sending…" : "Send feedback"}</button></div>
          </form>
        </Modal>
      )}
      {previewRow && (
        <Modal label={`Preview ${previewRow.title}`} onClose={() => { setPreviewRow(null); setPreview(null); }} size="wide" panelClassName="profile-preview-drawer">
          <div className="profile-preview-content">
            <p className="profile-command-eyebrow">STORY PREVIEW</p>
            {previewError ? <p className="profile-admin-error" role="alert">{previewError}</p> : !preview ? <p className="profile-admin-muted" aria-busy="true">Loading preview…</p> : (
              <>
                <div className="profile-preview-meta"><span className="profile-beat-pill">{preview.beat}</span><StatusLabel status="pending" label={SOURCE_LABELS[preview.sourceType as Approval["sourceType"]] ?? preview.sourceType} /><span>{preview.articleType}</span></div>
                <h2>{preview.title}</h2>
                {preview.dek && <p className="profile-preview-dek">{preview.dek}</p>}
                <p className="profile-admin-muted">By {preview.author}</p>
                {preview.lead && <p className="profile-preview-lead">{preview.lead}</p>}
                <div className="profile-preview-body">{preview.body.map((text, index) => <p key={index}>{text}</p>)}</div>
                {previewRow.approvalStatus === "pending" && <div className="profile-modal-actions"><button type="button" className="profile-command-secondary" onClick={() => { setPreviewRow(null); setRequestRow(previewRow); }}>Request changes</button><button type="button" className="profile-command-primary" disabled={approveBusy} onClick={() => { const row = previewRow; setPreviewRow(null); approveWithUndo(row); }}>Approve</button></div>}
              </>
            )}
          </div>
        </Modal>
      )}
      <span className="sr-only" aria-live="polite">{selectedTab}</span>
    </div>
  );
}
