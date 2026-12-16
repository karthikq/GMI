"use client";

import { useCallback, useState } from "react";

type Invitation = {
  id: string;
  email: string;
  role: string;
  status: string;
  emailDeliveryStatus: string;
  createdAt: string;
  expiresAt: string;
  invitedByName: string;
  acceptedBy?: string;
  acceptedUserName?: string;
  resendCount: number;
};

export type InvitationDashboardData = {
  page: number;
  pages: number;
  total: number;
  invitations: Invitation[];
  stats: {
    total: number;
    pending: number;
    accepted: number;
    declined: number;
    expired: number;
    revoked: number;
    emailFailures: number;
  };
};

const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function InvitationDashboard({
  initialData,
  initialError = "",
}: {
  initialData: InvitationDashboardData;
  initialError?: string;
}) {
  const [data, setData] = useState<InvitationDashboardData | null>(initialData);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async (nextPage = page) => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(nextPage) });
    if (search.trim()) params.set("search", search.trim());
    if (role) params.set("role", role);
    if (status) params.set("status", status);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      const response = await fetch(`/api/admin/invitations?${params}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = (await response.json().catch(() => ({}))) as InvitationDashboardData & { error?: string };
      if (!response.ok) throw new Error(result.error || "Couldn't load invitations.");
      setData(result);
      setPage(result.page);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Couldn't load invitations.");
    } finally {
      setLoading(false);
    }
  }, [from, page, role, search, status, to]);

  const applyFilters = (event: React.FormEvent) => {
    event.preventDefault();
    void load(1);
  };

  const action = async (id: string, operation: "resend" | "revoke") => {
    setBusyId(id);
    setError("");
    try {
      const response = await fetch(`/api/admin/invitations/${encodeURIComponent(id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: operation }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Invitation action failed.");
      await load(page);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Invitation action failed.");
    } finally {
      setBusyId("");
    }
  };

  const stats = data?.stats;
  return (
    <div className="invitation-admin">
      <dl className="profile-stats invitation-stats">
        {[
          ["Total", stats?.total],
          ["Pending", stats?.pending],
          ["Accepted", stats?.accepted],
          ["Declined", stats?.declined],
          ["Expired", stats?.expired],
          ["Revoked", stats?.revoked],
          ["Email failures", stats?.emailFailures],
        ].map(([label, count]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{count ?? "—"}</dd>
          </div>
        ))}
      </dl>

      <form className="invitation-filters" onSubmit={applyFilters}>
        <label>
          <span>Search email</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} maxLength={100} />
        </label>
        <label>
          <span>Role</span>
          <select value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="">All roles</option>
            <option value="journalist">Journalist</option>
            <option value="editor">Editor</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        <label>
          <span>Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="declined">Declined</option>
            <option value="expired">Expired</option>
            <option value="revoked">Revoked</option>
          </select>
        </label>
        <label>
          <span>From</span>
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          <span>To</span>
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <button className="button small" type="submit" disabled={loading}>Apply filters</button>
      </form>

      {error && <p className="form-note error" role="alert">{error}</p>}
      {!data ? (
        <div className="invitation-empty">
          <p>Invitation data isn&rsquo;t available right now.</p>
          <button type="button" className="button small" onClick={() => void load(1)} disabled={loading}>
            {loading ? "Loading…" : "Retry"}
          </button>
        </div>
      ) : null}
      {!loading && data?.invitations.length === 0 ? (
        <div className="invitation-empty">
          <h2>No invitations found</h2>
          <p>Try changing the search or filters, or invite a colleague from the profile menu.</p>
        </div>
      ) : null}
      {data && data.invitations.length > 0 ? (
        <>
          <div className="invitation-table-wrap">
            <table className="invitation-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Email</th>
                  <th>Invited by</th>
                  <th>Created</th>
                  <th>Expires</th>
                  <th>Accepted user</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.invitations.map((invite) => {
                  const active = invite.status === "pending" || invite.status === "expired";
                  return (
                    <tr key={invite.id}>
                      <td>{invite.email}</td>
                      <td>{invite.role}</td>
                      <td><span className={`invitation-status ${invite.status}`}>{invite.status}</span></td>
                      <td><span className={`invitation-delivery ${invite.emailDeliveryStatus}`}>{invite.emailDeliveryStatus}</span></td>
                      <td>{invite.invitedByName}</td>
                      <td>{dateLabel(invite.createdAt)}</td>
                      <td>{dateLabel(invite.expiresAt)}</td>
                      <td>{invite.acceptedUserName || invite.acceptedBy || "—"}</td>
                      <td>
                        {active ? (
                          <div className="invitation-row-actions">
                            <button
                              type="button"
                              className="button small outline"
                              disabled={busyId === invite.id || invite.emailDeliveryStatus === "sending"}
                              onClick={() => void action(invite.id, "resend")}
                            >
                              {busyId === invite.id
                                ? "Working…"
                                : invite.emailDeliveryStatus === "failed"
                                  ? "Retry email"
                                  : "Resend"}
                            </button>
                            <button
                              type="button"
                              className="button small danger"
                              disabled={busyId === invite.id}
                              onClick={() => {
                                if (window.confirm(`Revoke the invitation for ${invite.email}?`)) {
                                  void action(invite.id, "revoke");
                                }
                              }}
                            >
                              Revoke
                            </button>
                          </div>
                        ) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <nav className="invitation-pagination" aria-label="Invitation pages">
            <button type="button" className="button small outline" disabled={page <= 1 || loading} onClick={() => void load(page - 1)}>
              Previous
            </button>
            <span>Page {page} of {data.pages} · {data.total} invitations</span>
            <button type="button" className="button small outline" disabled={page >= data.pages || loading} onClick={() => void load(page + 1)}>
              Next
            </button>
          </nav>
        </>
      ) : null}
      {loading && data ? <p className="invitation-loading">Updating…</p> : null}
    </div>
  );
}
