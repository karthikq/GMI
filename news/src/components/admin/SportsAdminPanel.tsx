"use client";

import { useCallback, useEffect, useState } from "react";
import type { SportsConfig, Sport, ProviderName } from "@/lib/sports/types";

type ProviderStatus = {
  id: ProviderName;
  name: string;
  source: string;
  license: string;
  configured: boolean;
  licensed: boolean;
  enabled: boolean;
  status: string;
  totalImportedMatches: number;
  availableCompetitions: string[];
  importedSeasons: string[];
  synchronizationError: string | null;
  requestsToday?: number;
  dailyLimit?: number;
  lastSuccessfulSync: string | null;
  activeMatches: number;
};
type DiscoveredCompetition = { id: string; name: string; sport: Sport };
type Dashboard = {
  config: SportsConfig;
  providers: ProviderStatus[];
  competitions: DiscoveredCompetition[];
  lastSync: { at: string; synchronized: number; errors: string[] } | null;
};

const SPORTS: Array<{ id: Sport; name: string }> = [
  { id: "cricket", name: "Cricket" },
  { id: "football", name: "Football" },
  { id: "tennis", name: "Tennis" },
  { id: "formula-1", name: "Formula 1" },
  { id: "badminton", name: "Badminton" },
  { id: "kabaddi", name: "Kabaddi" },
];

export default function SportsAdminPanel() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [config, setConfig] = useState<SportsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/sports", { cache: "no-store" });
      const data = await response.json() as Dashboard & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Sports dashboard could not be loaded.");
      setDashboard(data);
      setConfig(data.config);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sports dashboard could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const save = async () => {
    if (!config) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/admin/sports", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await response.json() as { config?: SportsConfig; error?: string };
      if (!response.ok || !data.config) throw new Error(data.error ?? "Sports configuration could not be saved.");
      setConfig(data.config);
      setMessage("Sports configuration saved.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sports configuration could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const sync = async () => {
    setSyncing(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/admin/sports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const data = await response.json() as { synchronized?: number; errors?: string[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? data.errors?.join(" ") ?? "Manual synchronization failed.");
      setMessage(`${data.synchronized ?? 0} provider feeds synchronized.`);
      if (data.errors?.length) setError(data.errors.join(" "));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Manual synchronization failed.");
    } finally {
      setSyncing(false);
    }
  };

  const updateConfig = (fn: (value: SportsConfig) => SportsConfig) => {
    setConfig((current) => current ? fn(structuredClone(current)) : current);
  };

  if (loading && !dashboard) return <p className="sports-admin-state" role="status">Loading sports data status…</p>;
  if (!dashboard || !config) return <p className="form-note error" role="alert">{error || "Sports dashboard unavailable."}</p>;

  return (
    <div className="sports-admin">
      {error && <p className="sports-data-error" role="alert">{error}</p>}
      {message && <p className="sports-admin-message" role="status">{message}</p>}

      <section className="sports-admin-section">
        <div className="section-head"><h2>Sports homepage sections</h2></div>
        <label className="sports-admin-toggle">
          <input type="checkbox" checked={config.homepageSections.showOnFieldToday} onChange={(event) => updateConfig((draft) => ({
            ...draft,
            homepageSections: { ...draft.homepageSections, showOnFieldToday: event.target.checked },
          }))} />
          Show “On the Field Today”
        </label>
        <label className="sports-admin-toggle">
          <input type="checkbox" checked={config.homepageSections.showFootballHighlights} onChange={(event) => updateConfig((draft) => ({
            ...draft,
            homepageSections: { ...draft.homepageSections, showFootballHighlights: event.target.checked },
          }))} />
          Show “Latest Football Match Highlights &amp; Clips”
        </label>
      </section>

      <section className="sports-admin-section">
        <div className="section-head"><h2>Provider status</h2><button type="button" disabled={syncing} onClick={() => void sync()}>{syncing ? "Refreshing…" : "Synchronize now"}</button></div>
        <div className="sports-admin-provider-grid">
          {dashboard.providers.map((provider) => {
            const remaining = provider.dailyLimit === undefined ? undefined : Math.max(0, provider.dailyLimit - (provider.requestsToday ?? 0));
            return (
              <article className="sports-admin-provider" key={provider.id}>
                <h3>{provider.name}</h3>
                <p className={`sports-admin-connection ${provider.enabled && provider.configured ? "connected" : ""}`}>
                  {provider.id === "manual" ? "Editor-managed original coverage" : provider.id === "cricketdata" || provider.id === "api-football"
                    ? !provider.licensed ? "Commercial license confirmation required" : provider.configured ? provider.enabled ? "Licensed · configured · enabled" : "Licensed · configured · disabled" : "API key missing"
                    : provider.enabled ? provider.status : "Disabled"}
                </p>
                <p className="side-note"><b>Source:</b> {provider.source}<br /><b>Licence:</b> {provider.license}</p>
                <dl>
                  {provider.requestsToday !== undefined && <div><dt>Requests today</dt><dd>{provider.requestsToday}</dd></div>}
                  {remaining !== undefined && <div><dt>Local quota remaining</dt><dd>{remaining} / {provider.dailyLimit}</dd></div>}
                  <div><dt>Imported matches</dt><dd>{provider.totalImportedMatches.toLocaleString()}</dd></div>
                  <div><dt>Competitions</dt><dd>{provider.availableCompetitions.length}</dd></div>
                  <div><dt>Seasons</dt><dd>{provider.importedSeasons.length || "—"}</dd></div>
                  <div><dt>Active matches</dt><dd>{provider.activeMatches}</dd></div>
                  <div><dt>Last successful sync</dt><dd>{provider.lastSuccessfulSync ? new Date(provider.lastSuccessfulSync).toLocaleString() : "Never"}</dd></div>
                </dl>
                {provider.synchronizationError && <p className="sports-admin-errors">{provider.synchronizationError}</p>}
                <label className="sports-admin-toggle"><input type="checkbox" checked={config.providers[provider.id].enabled} onChange={(event) => updateConfig((draft) => ({
                  ...draft,
                  providers: { ...draft.providers, [provider.id]: { enabled: event.target.checked } },
                }))} />Enable provider</label>
              </article>
            );
          })}
        </div>
        <p className="side-note">OpenFootball is public-domain data. Cricsheet JSON requires ODC Attribution 1.0; public coverage must credit Cricsheet and link to its licence. Legacy paid providers remain disabled by default and require server credentials plus licensing confirmation.</p>
      </section>

      <section className="sports-admin-section">
        <div className="section-head"><h2>Automatic synchronization</h2></div>
        <label className="sports-admin-toggle"><input type="checkbox" checked={config.automaticSync.enabled} onChange={(event) => updateConfig((draft) => ({
          ...draft, automaticSync: { ...draft.automaticSync, enabled: event.target.checked },
        }))} />Enable scheduled dataset synchronization</label>
        <label className="sports-admin-sync-interval">Interval (hours)
          <input type="number" min={1} max={24} value={config.automaticSync.intervalHours} onChange={(event) => updateConfig((draft) => ({
            ...draft, automaticSync: { ...draft.automaticSync, intervalHours: Number(event.target.value) },
          }))} />
        </label>
        <p className="side-note">Scheduled open-data imports run every {config.automaticSync.intervalHours} hours. A cron trigger must call the synchronization endpoint; manual synchronization bypasses this interval.</p>
      </section>

      <section className="sports-admin-section">
        <div className="section-head"><h2>Enabled sports</h2></div>
        <div className="sports-admin-sports">
          {SPORTS.map((sport) => (
            <label key={sport.id} className="sports-admin-toggle">
              <input type="checkbox" checked={config.enabledSports.includes(sport.id)} onChange={(event) => updateConfig((draft) => ({
                ...draft,
                enabledSports: event.target.checked
                  ? [...new Set([...draft.enabledSports, sport.id])]
                  : draft.enabledSports.filter((item) => item !== sport.id),
              }))} />
              {sport.name}
            </label>
          ))}
        </div>
        <p className="side-note">Live data adapters are currently available only for Cricket and Football. Other sports remain unavailable until a licensed provider is configured.</p>
      </section>

      <section className="sports-admin-section">
        <div className="section-head"><h2>Competitions</h2></div>
        {dashboard.competitions.length ? (
          <div className="sports-admin-competitions">
            {dashboard.competitions.map((competition) => {
              const selected = config.competitions.find((item) => item.id === competition.id && item.sport === competition.sport);
              const enabled = selected?.enabled !== false;
              return (
                <label className="sports-admin-toggle" key={`${competition.sport}:${competition.id}`}>
                  <input type="checkbox" checked={enabled} onChange={(event) => updateConfig((draft) => {
                    const others = draft.competitions.filter((item) => !(item.id === competition.id && item.sport === competition.sport));
                    return { ...draft, competitions: [...others, { ...competition, enabled: event.target.checked }] };
                  })} />
                  {competition.name} <small>{competition.sport}</small>
                </label>
              );
            })}
          </div>
        ) : <p className="side-note">Competitions appear here after a provider returns valid match data.</p>}
      </section>

      <section className="sports-admin-section">
        <div className="section-head"><h2>Polling intervals</h2></div>
        <div className="sports-admin-intervals">
          {(["live", "upcoming", "results"] as const).map((state) => (
            <label key={state}>{state[0].toUpperCase() + state.slice(1)} (seconds)
              <input type="number" min={state === "live" ? 15 : 60} max={state === "live" ? 300 : state === "upcoming" ? 3600 : 86400} step="15" value={config.refreshIntervals[state]} onChange={(event) => updateConfig((draft) => ({
                ...draft,
                refreshIntervals: { ...draft.refreshIntervals, [state]: Number(event.target.value) },
              }))} />
            </label>
          ))}
        </div>
      </section>

      <section className="sports-admin-section">
        <div className="section-head"><h2>Synchronization</h2></div>
        <p>Last sync: {dashboard.lastSync ? new Date(dashboard.lastSync.at).toLocaleString() : "Never"} · {dashboard.lastSync?.synchronized ?? 0} feed(s) updated</p>
        {dashboard.lastSync?.errors.length ? <ul className="sports-admin-errors">{dashboard.lastSync.errors.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="side-note">No synchronization errors recorded.</p>}
      </section>

      <div className="sports-admin-save">
        <button type="button" disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save sports settings"}</button>
      </div>
    </div>
  );
}
