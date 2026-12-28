"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./sportsAdmin.module.css";
import {
  fetchSportData,
  HIGHLIGHTLY_SPORTS,
  type HighlightlySport,
  type SportsAdminSnapshot,
  type SportsApiConfig,
  type SportsConfigItem,
  type SportsProvider,
  type SportDataResult,
} from "@/lib/sportsApi";

type Notice = { kind: "success" | "error" | "info"; text: string };
type ErrorPayload = { error?: string };

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function count(value: number | undefined) {
  return (value ?? 0).toLocaleString();
}

async function readPayload<T>(response: Response): Promise<T & ErrorPayload> {
  return response.json() as Promise<T & ErrorPayload>;
}

export default function SportsApiDashboard() {
  const [snapshot, setSnapshot] = useState<SportsAdminSnapshot | null>(null);
  const [config, setConfig] = useState<SportsApiConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [testSport, setTestSport] = useState<HighlightlySport>("cricket");
  const [endpoint, setEndpoint] = useState("matches");
  const [query, setQuery] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<SportDataResult<unknown> | null>(null);
  const [testError, setTestError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/sports/highlightly/config", { cache: "no-store" });
      const payload = await readPayload<SportsAdminSnapshot>(response);
      if (!response.ok || !payload.config) {
        throw new Error(payload.error || "Sports API settings could not be loaded.");
      }
      setSnapshot(payload);
      setConfig(payload.config);
      setNotice(null);
    } catch (error) {
      setNotice({ kind: "error", text: errorText(error, "Sports API settings could not be loaded.") });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const sortedSports = useMemo(
    () => [...(config?.sports ?? [])].sort((left, right) => left.order - right.order),
    [config?.sports],
  );

  const updateSport = (id: HighlightlySport, update: Partial<SportsConfigItem>) => {
    setConfig((current) => current ? ({
      ...current,
      sports: current.sports.map((sport) => sport.id === id ? { ...sport, ...update } : sport),
    }) : current);
  };

  const reorderSport = (index: number, offset: -1 | 1) => {
    setConfig((current) => {
      if (!current) return current;
      const ordered = [...current.sports].sort((left, right) => left.order - right.order);
      const target = index + offset;
      if (target < 0 || target >= ordered.length) return current;
      [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
      return { ...current, sports: ordered.map((sport, order) => ({ ...sport, order })) };
    });
  };

  const save = async () => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/sports/highlightly/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          enabled: config.enabled,
          provider: config.provider,
          cacheTTL: config.cacheTTL,
          sports: config.sports,
        }),
      });
      const payload = await readPayload<SportsAdminSnapshot>(response);
      if (!response.ok || !payload.config) {
        throw new Error(payload.error || "Sports API settings could not be saved.");
      }
      setSnapshot(payload);
      setConfig(payload.config);
      setNotice({ kind: "success", text: "Sports API settings saved." });
    } catch (error) {
      setNotice({ kind: "error", text: errorText(error, "Sports API settings could not be saved.") });
    } finally {
      setSaving(false);
    }
  };

  const clearCache = async (sport?: HighlightlySport) => {
    if (clearing) return;
    const previousCount = snapshot?.cacheSize ?? 0;
    setClearing(true);
    setNotice({ kind: "info", text: sport ? `Clearing ${sport} cache…` : "Clearing all cached sports data…" });
    if (!sport) {
      setSnapshot((current) => current ? { ...current, cacheSize: 0 } : current);
    }
    try {
      const response = await fetch("/api/admin/sports/highlightly/cache/clear", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(sport ? { sport } : {}),
      });
      const payload = await readPayload<{ ok?: boolean; cleared?: number; cacheSize?: number }>(response);
      if (!response.ok) throw new Error(payload.error || "Sports cache could not be cleared.");
      setSnapshot((current) => current
        ? { ...current, cacheSize: payload.cacheSize ?? Math.max(0, previousCount - (payload.cleared ?? 0)) }
        : current);
      setNotice({
        kind: "success",
        text: `${payload.cleared ?? 0} cached ${payload.cleared === 1 ? "entry" : "entries"} cleared.`,
      });
    } catch (error) {
      setSnapshot((current) => current ? { ...current, cacheSize: previousCount } : current);
      setNotice({ kind: "error", text: errorText(error, "Sports cache could not be cleared.") });
    } finally {
      setClearing(false);
    }
  };

  const runTest = async (sport = testSport, path = endpoint) => {
    setTesting(true);
    setTestResult(null);
    setTestError("");
    try {
      const params = new URLSearchParams(query.trim().replace(/^\?/, ""));
      const result = await fetchSportData(sport, path, params);
      setTestResult(result);
      if (!result.ok) {
        const message = (result.data as ErrorPayload | null)?.error;
        setTestError(message || `Sports API returned status ${result.status}.`);
      }
    } catch (error) {
      setTestError(errorText(error, "Sports API request failed."));
    } finally {
      setTesting(false);
    }
  };

  const hitRate = snapshot
    ? snapshot.config.stats.cacheHits + snapshot.config.stats.apiCalls
      ? Math.round(snapshot.config.stats.cacheHits / (snapshot.config.stats.cacheHits + snapshot.config.stats.apiCalls) * 100)
      : 0
    : 0;
  const quotaLimit = snapshot?.config.quota.limit ?? 0;
  const quotaRemaining = snapshot?.config.quota.remaining ?? 0;
  const quotaPercent = quotaLimit > 0 ? Math.min(100, Math.max(0, quotaRemaining / quotaLimit * 100)) : 0;

  return (
    <section className={styles.dashboard} aria-labelledby="sports-api-title" aria-busy={loading}>
      <header className={styles.topbar}>
        <div className={styles.titleBlock}>
          <p className={styles.eyebrow}>Admin · Live data</p>
          <h1 id="sports-api-title">Sports API Control</h1>
          <p>Configure Highlightly All Sports, monitor usage and test live endpoints.</p>
        </div>
        <div className={styles.headerControls}>
          <span className={`${styles.keyStatus} ${!snapshot && loading ? styles.keyChecking : snapshot?.hasKey ? styles.keyReady : styles.keyMissing}`}>
            <span aria-hidden="true" />
            {!snapshot && loading
              ? "Checking API key…"
              : snapshot?.hasKey
                ? `${snapshot.config.provider === "direct" ? "Direct" : "RapidAPI"} Key Configured`
                : `Missing ${snapshot?.config.provider === "direct" ? "HIGHLIGHTLY_API_KEY" : "RAPIDAPI_SPORTS_KEY"}`}
          </span>
          <label className={styles.masterToggle}>
            <span>Live API</span>
            <input
              type="checkbox"
              role="switch"
              aria-label="Enable Highlightly sports API"
              checked={config?.enabled ?? false}
              disabled={!config || loading}
              onChange={(event) => setConfig((current) => current ? { ...current, enabled: event.target.checked } : current)}
            />
            <span className={styles.switchTrack} aria-hidden="true" />
            <span className={styles.switchState}>{config?.enabled ? "On" : "Off"}</span>
          </label>
          <div className={styles.headerActions}>
            <button type="button" className={styles.outlineButton} onClick={() => void clearCache()} disabled={!snapshot || clearing}>
              {clearing ? "Clearing…" : "Clear All Cache"}
            </button>
            <button type="button" className={styles.primaryButton} onClick={() => void save()} disabled={!config || saving || loading}>
              {saving ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </div>
      </header>

      {notice && (
        <p className={`${styles.notice} ${styles[`notice_${notice.kind}`]}`} role={notice.kind === "error" ? "alert" : "status"}>
          {notice.text}
        </p>
      )}
      {loading && !snapshot ? (
        <div className={styles.loading} role="status"><span /> Loading sports API settings…</div>
      ) : !snapshot || !config ? (
        <div className={styles.loadError}>
          <p>{notice?.text || "Sports API settings are unavailable."}</p>
          <button type="button" className={styles.outlineButton} onClick={() => void load()}>Try again</button>
        </div>
      ) : (
        <>
          <section className={styles.kpiGrid} aria-label="Quota and cache metrics">
            <article className={styles.kpiCard}>
              <p>Daily quota remaining</p>
              <strong>{quotaLimit ? `${count(quotaRemaining)} / ${count(quotaLimit)}` : "—"}</strong>
              <div className={styles.progressTrack} role="progressbar" aria-label="Quota remaining" aria-valuenow={Math.round(quotaPercent)} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${quotaPercent}%` }} />
              </div>
              <small>{quotaLimit ? `${Math.round(quotaPercent)}% remaining` : "Waiting for provider quota headers"}</small>
            </article>
            <article className={styles.kpiCard}>
              <p>API calls <span>Live</span></p>
              <strong>{count(config.stats.apiCalls)}</strong>
              <small>Since sports API tracking began</small>
            </article>
            <article className={styles.kpiCard}>
              <p>Cache hits</p>
              <strong>{count(config.stats.cacheHits)}</strong>
              <small>{hitRate}% hit rate · all tracked requests</small>
            </article>
            <article className={styles.kpiCard}>
              <p>Active cached keys</p>
              <strong>{count(snapshot.cacheSize)}</strong>
              <small>In-memory entries on this server</small>
            </article>
          </section>

          <section className={styles.panel} aria-labelledby="settings-heading">
            <header className={styles.sectionHeading}>
              <div><p className={styles.eyebrow}>Configuration</p><h2 id="settings-heading">Global settings</h2></div>
            </header>
            <div className={styles.settingsGrid}>
              <label className={styles.field}>
                <span>API provider</span>
                <select
                  value={config.provider}
                  onChange={(event) => setConfig((current) => current ? { ...current, provider: event.target.value as SportsProvider } : current)}
                >
                  <option value="rapidapi">RapidAPI · sport-highlights-api.p.rapidapi.com</option>
                  <option value="direct">Direct · sports.highlightly.net</option>
                </select>
                <small className={styles.activeHost}>Active upstream host: {snapshot.activeHost}</small>
              </label>
              <div className={styles.ttlFields}>
                {([
                  ["matchesSeconds", "Matches"],
                  ["highlightsSeconds", "Highlights"],
                  ["standingsSeconds", "Standings"],
                  ["staticSeconds", "Static · countries / leagues / teams"],
                ] as const).map(([field, label]) => (
                  <label className={styles.field} key={field}>
                    <span>{label} <small>(seconds)</small></span>
                    <input
                      type="number"
                      min={0}
                      max={604800}
                      step={1}
                      value={config.cacheTTL[field]}
                      onChange={(event) => {
                        const value = event.target.value === "" ? 0 : Number(event.target.value);
                        setConfig((current) => current ? ({
                          ...current,
                          cacheTTL: { ...current.cacheTTL, [field]: Number.isFinite(value) ? value : 0 },
                        }) : current);
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="sports-heading">
            <header className={styles.sectionHeading}>
              <div><p className={styles.eyebrow}>11 Highlightly prefixes</p><h2 id="sports-heading">Sports management</h2></div>
              <p className={styles.sectionMeta}>{config.sports.filter((sport) => sport.enabled).length} enabled</p>
            </header>
            <div className={styles.tableScroller}>
              <table className={styles.sportsTable}>
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                    <th scope="col">Sport / Prefix</th>
                    <th scope="col">Enabled</th>
                    <th scope="col">Show in nav</th>
                    <th scope="col">Default league ID</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedSports.map((sport, index) => (
                    <tr key={sport.id}>
                      <td>
                        <div className={styles.orderControls}>
                          <button type="button" aria-label={`Move ${sport.label} up`} disabled={index === 0} onClick={() => reorderSport(index, -1)}>↑</button>
                          <span>{index + 1}</span>
                          <button type="button" aria-label={`Move ${sport.label} down`} disabled={index === sortedSports.length - 1} onClick={() => reorderSport(index, 1)}>↓</button>
                        </div>
                      </td>
                      <td>
                        <strong>{sport.label}</strong>
                        <code>/{sport.id}</code>
                      </td>
                      <td>
                        <label className={styles.tableToggle}>
                          <input type="checkbox" checked={sport.enabled} onChange={(event) => updateSport(sport.id, { enabled: event.target.checked })} />
                          <span>{sport.enabled ? "On" : "Off"}</span>
                        </label>
                      </td>
                      <td>
                        <label className={styles.tableToggle}>
                          <input type="checkbox" checked={sport.showInNav} onChange={(event) => updateSport(sport.id, { showInNav: event.target.checked })} />
                          <span>{sport.showInNav ? "Shown" : "Hidden"}</span>
                        </label>
                      </td>
                      <td>
                        <input
                          className={styles.leagueInput}
                          aria-label={`${sport.label} default league ID`}
                          value={sport.defaultLeagueId}
                          maxLength={100}
                          onChange={(event) => updateSport(sport.id, { defaultLeagueId: event.target.value })}
                        />
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <button type="button" onClick={() => void clearCache(sport.id)} disabled={clearing}>Clear cache</button>
                          <button
                            type="button"
                            onClick={() => {
                              setTestSport(sport.id);
                              setEndpoint("matches");
                              document.getElementById("sports-api-tester")?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }}
                          >Test API</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={styles.panel} id="sports-api-tester" aria-labelledby="tester-heading">
            <header className={styles.sectionHeading}>
              <div><p className={styles.eyebrow}>Live request</p><h2 id="tester-heading">Endpoint tester</h2></div>
            </header>
            <form
              className={styles.testerForm}
              onSubmit={(event) => {
                event.preventDefault();
                void runTest();
              }}
            >
              <label className={styles.field}>
                <span>Sport</span>
                <select value={testSport} onChange={(event) => setTestSport(event.target.value as HighlightlySport)}>
                  {HIGHLIGHTLY_SPORTS.map((sport) => <option key={sport.id} value={sport.id}>{sport.label} · /{sport.id}</option>)}
                </select>
              </label>
              <label className={styles.field}>
                <span>Endpoint</span>
                <input value={endpoint} onChange={(event) => setEndpoint(event.target.value)} placeholder="matches" required />
              </label>
              <label className={styles.field}>
                <span>Query string <small>(optional)</small></span>
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="date=2026-12-27" />
              </label>
              <button className={styles.primaryButton} type="submit" disabled={testing}>
                {testing ? "Running…" : "Run Test"}
              </button>
            </form>
            {testError && <p className={styles.testError} role="alert">{testError}</p>}
            {testResult && (
              <section className={styles.testOutput} aria-label="Sports API test response">
                <div className={styles.resultMeta}>
                  <span className={testResult.ok ? styles.statusGood : styles.statusBad}>HTTP {testResult.status}</span>
                  <span className={styles.cacheBadge} data-cache={testResult.cache?.toLowerCase() || "none"}>X-Cache: {testResult.cache ?? "—"}</span>
                  <span>{testResult.responseTimeMs} ms</span>
                </div>
                <pre className={styles.jsonPreview}>{JSON.stringify(testResult.data, null, 2)}</pre>
              </section>
            )}
          </section>
        </>
      )}
    </section>
  );
}
