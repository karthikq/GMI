"use client";

import { useEffect, useState } from "react";

const TYPES = [
  "ANNOUNCEMENT", "ARTICLE", "ARTICLE_ROUNDUP", "BREAKING_NEWS", "DESK_UPDATE",
  "EDITORIAL_PICK", "LIVE_COVERAGE", "MARKET_UPDATE", "NEWSLETTER", "PREMIUM_CONTENT",
  "PROMOTIONAL", "RECOMMENDED", "SUBSCRIPTION", "SYSTEM", "TRENDING",
] as const;

const GLOBAL_AUDIENCES: { value: string; label: string }[] = [
  { value: "all-push", label: "All push subscribers" },
  { value: "all-users", label: "All signed-in readers" },
  { value: "anonymous", label: "Anonymous subscribers" },
  { value: "authenticated", label: "Signed-in subscribers" },
  { value: "free", label: "Free readers" },
  { value: "premium", label: "Premium readers" },
  { value: "active", label: "Recently active" },
  { value: "inactive", label: "Inactive" },
];
const TARGETED_AUDIENCES: { value: string; label: string }[] = [
  { value: "desks", label: "Selected desks" },
  { value: "newsletter", label: "Newsletter subscribers" },
  { value: "users", label: "Specific readers" },
];

type Hit = { slug: string; title: string; sectionName: string; dek: string; image: string; desk: string; url: string };
type Estimate = { users: number; devices: number; inapp: number; push: number } | null;

export default function NotifyComposer({
  sections, canGlobal, canBreaking, canSchedule,
}: {
  sections: { slug: string; name: string }[];
  canGlobal: boolean;
  canBreaking: boolean;
  canSchedule: boolean;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("ANNOUNCEMENT");
  const [priority, setPriority] = useState("NORMAL");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [image, setImage] = useState("");
  const [url, setUrl] = useState("/");
  const [expiresAt, setExpiresAt] = useState("");
  const [channels, setChannels] = useState<string[]>(["IN_APP", "WEB_PUSH"]);
  const [audienceKind, setAudienceKind] = useState<string>(canGlobal ? "all-push" : "desks");
  const [desks, setDesks] = useState<string[]>([]);
  const [letterId, setLetterId] = useState("");
  const [emails, setEmails] = useState("");
  const [days, setDays] = useState("30");
  const [sendAt, setSendAt] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [searchQ, setSearchQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [estimate, setEstimate] = useState<Estimate>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const audience = () => ({
    kind: audienceKind,
    ...(audienceKind === "desks" ? { desks } : {}),
    ...(audienceKind === "newsletter" ? { letterId } : {}),
    ...(audienceKind === "users" ? { emails: emails.split(/[\s,;]+/).filter(Boolean) } : {}),
    ...(["active", "inactive"].includes(audienceKind) ? { days: Number(days) || 30 } : {}),
  });

  const payload = (sendAtIso?: string) => ({
    name: name || `${type} ${new Date().toISOString().slice(0, 10)}`,
    type,
    priority,
    content: {
      title, body,
      ...(image.trim() ? { image: image.trim() } : {}),
      url: url || "/",
    },
    audience: audience(),
    channels,
    ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
    ...(sendAtIso ? { sendAt: sendAtIso } : {}),
    timeZone: "Asia/Kolkata",
    ...(picked.length ? { articleSlugs: picked } : {}),
    ...(picked.length === 1 ? { articleSlug: picked[0] } : {}),
  });

  // Debounced article search for the picker.
  useEffect(() => {
    const t = setTimeout(async () => {
      if (searchQ.trim().length < 2) { setHits([]); return; }
      setSearching(true);
      try {
        const res = await fetch(`/api/admin/notifications/articles?q=${encodeURIComponent(searchQ)}`);
        if (res.ok) setHits((await res.json()).articles ?? []);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchQ]);

  async function estimateAudience() {
    setEstimate(null);
    const res = await fetch("/api/admin/notifications/audience-estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audience: audience(), channels }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setEstimate(data.estimate ?? null);
  }

  async function submit(mode: "draft" | "send" | "schedule") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/notifications/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed (${res.status})`);
      const id = data.campaign?.id ?? data.id;
      if (mode !== "draft" && id) {
        const act = await fetch(`/api/admin/notifications/campaigns/${id}/${mode}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mode === "schedule" ? { sendAt: new Date(sendAt).toISOString() } : {}),
        });
        const actData = await act.json().catch(() => ({}));
        if (!act.ok) throw new Error(actData.error || `Action failed (${act.status})`);
      }
      setMsg({ ok: true, text: mode === "draft" ? "Draft saved — find it under Campaigns." : mode === "send" ? "Campaign queued for sending." : "Campaign scheduled." });
      setConfirmSend(false);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Failed" });
    } finally {
      setBusy(false);
    }
  }

  function pickArticle(hit: Hit) {
    if (picked.includes(hit.slug)) {
      setPicked(picked.filter((s) => s !== hit.slug));
      return;
    }
    const next = [...picked, hit.slug].slice(0, 10);
    setPicked(next);
    if (next.length === 1) {
      setType("ARTICLE");
      setTitle(hit.title);
      setBody(hit.dek || hit.title);
      setUrl(hit.url);
      if (hit.image) setImage(hit.image);
      if (hit.desk && !desks.includes(hit.desk)) setDesks([...desks, hit.desk]);
    } else {
      setType("ARTICLE_ROUNDUP");
      if (!title) setTitle(`${next.length} stories to read now`);
      setUrl("/");
    }
  }

  const audienceOptions = canGlobal ? [...GLOBAL_AUDIENCES, ...TARGETED_AUDIENCES] : TARGETED_AUDIENCES;
  const breaking = priority === "URGENT" || type === "BREAKING_NEWS";

  return (
    <div className="nc-composer">
      <div className="nc-composer-main">
        <section className="side-block">
          <h2 className="rule-heading">Content source</h2>
          <label className="nc-field">
            <span>Pick published articles (optional)</span>
            <input type="search" placeholder="Search headlines…" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} />
          </label>
          {searching && <small className="side-note">Searching…</small>}
          {!!hits.length && (
            <ul className="nc-hits">
              {hits.map((h) => (
                <li key={h.slug}>
                  <button type="button" onClick={() => pickArticle(h)} className={picked.includes(h.slug) ? "on" : ""}>
                    <strong>{h.title}</strong>
                    <small>{h.sectionName} · /{h.slug}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!!picked.length && (
            <p className="side-note">{picked.length} article{picked.length > 1 ? "s" : ""} attached: {picked.join(", ")}</p>
          )}
        </section>

        <section className="side-block">
          <h2 className="rule-heading">Notification content</h2>
          <div className="nc-grid">
            <label className="nc-field"><span>Campaign name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Internal name" /></label>
            <label className="nc-field"><span>Type</span>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {TYPES.map((t) => <option key={t} value={t}>{t.replaceAll("_", " ")}</option>)}
              </select></label>
            <label className="nc-field"><span>Priority</span>
              <select value={priority} onChange={(e) => setPriority(e.target.value)} disabled={breaking && !canBreaking}>
                {["LOW", "NORMAL", "HIGH", "URGENT"].map((p) => (
                  <option key={p} value={p}>{p === "URGENT" && !canBreaking ? "URGENT (restricted)" : p}</option>
                ))}
              </select></label>
            <label className="nc-field"><span>Title <em className="nc-count">{title.length}/120</em></span>
              <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 120))} required />
              <small>Keep it under ~50 characters for mobile push.</small></label>
            <label className="nc-field"><span>Description <em className="nc-count">{body.length}/320</em></span>
              <textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, 320))} rows={3} required />
              <small>Keep it under ~120 characters for mobile push.</small></label>
            <label className="nc-field"><span>Destination URL</span>
              <input value={url} onChange={(e) => setUrl(e.target.value)} required />
              <small>Must be a path on this site.</small></label>
            <label className="nc-field"><span>Image URL (optional)</span>
              <input value={image} onChange={(e) => setImage(e.target.value)} placeholder="https://…" />
              <small>Used where the platform supports notification images.</small></label>
            <label className="nc-field"><span>Expires (optional)</span>
              <input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></label>
          </div>
        </section>

        <section className="side-block">
          <h2 className="rule-heading">Audience</h2>
          <div className="nc-grid">
            <label className="nc-field"><span>Audience</span>
              <select value={audienceKind} onChange={(e) => setAudienceKind(e.target.value)}>
                {audienceOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {!canGlobal && <small>Global audiences are restricted to admins.</small>}</label>
            {audienceKind === "desks" && (
              <div className="nc-field"><span>Desks</span>
                <div className="nc-checks">
                  {sections.map((s) => (
                    <label key={s.slug}>
                      <input type="checkbox" checked={desks.includes(s.slug)}
                        onChange={() => setDesks(desks.includes(s.slug) ? desks.filter((d) => d !== s.slug) : [...desks, s.slug])} />
                      {s.name}
                    </label>
                  ))}
                </div></div>
            )}
            {audienceKind === "newsletter" && (
              <label className="nc-field"><span>Newsletter id</span>
                <input value={letterId} onChange={(e) => setLetterId(e.target.value)} placeholder="Newsletter slug or id" /></label>
            )}
            {audienceKind === "users" && (
              <label className="nc-field"><span>Reader emails</span>
                <textarea rows={2} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="one@example.com, two@example.com" /></label>
            )}
            {["active", "inactive"].includes(audienceKind) && (
              <label className="nc-field"><span>Window (days)</span>
                <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} /></label>
            )}
            <div className="nc-field">
              <button type="button" className="button ghost small" onClick={estimateAudience}>Estimate reach</button>
              {estimate && (
                <small className="nc-est">
                  ~{estimate.users} readers · {estimate.devices} devices
                  {estimate.inapp ? ` · ${estimate.inapp} in-app` : ""}
                  {estimate.push ? ` · ${estimate.push} push` : ""}
                </small>
              )}
            </div>
          </div>
        </section>

        <section className="side-block">
          <h2 className="rule-heading">Channels & schedule</h2>
          <div className="nc-checks">
            <label><input type="checkbox" checked={channels.includes("IN_APP")}
              onChange={() => setChannels(channels.includes("IN_APP") ? channels.filter((c) => c !== "IN_APP") : [...channels, "IN_APP"])} />In-app inbox</label>
            <label><input type="checkbox" checked={channels.includes("WEB_PUSH")}
              onChange={() => setChannels(channels.includes("WEB_PUSH") ? channels.filter((c) => c !== "WEB_PUSH") : [...channels, "WEB_PUSH"])} />Browser push</label>
          </div>
          {canSchedule && (
            <label className="nc-field"><span>Schedule for (Asia/Kolkata)</span>
              <input type="datetime-local" value={sendAt} onChange={(e) => setSendAt(e.target.value)} /></label>
          )}
        </section>

        <div className="nc-composer-actions">
          <button className="button ghost" disabled={busy || !title || !body || !channels.length} onClick={() => submit("draft")}>
            Save draft
          </button>
          {canSchedule && (
            <button className="button ghost" disabled={busy || !sendAt || !title || !body || !channels.length} onClick={() => submit("schedule")}>
              Schedule
            </button>
          )}
          <button className="button" disabled={busy || !title || !body || !channels.length} onClick={() => setConfirmSend(true)}>
            Send…
          </button>
          {msg && <p className={msg.ok ? "ok" : "err"}>{msg.text}</p>}
        </div>
      </div>

      <aside className="nc-composer-preview">
        <section className="side-block">
          <h2 className="rule-heading">Preview</h2>
          <p className="side-note">Native appearance varies by browser and OS.</p>
          <div className="notif-card nc-preview">
            <div>
              <p className="notif-meta">{type.replaceAll("_", " ")} · {priority}</p>
              <strong>{title || "Notification title"}</strong>
              <p>{body || "Notification description"}</p>
            </div>
          </div>
          <div className="nc-pushmock">
            <div className="nc-pushmock-top"><span>🔔</span><small>Good Morning Indian · now</small></div>
            <strong>{title || "Notification title"}</strong>
            <p>{body || "Notification description"}</p>
          </div>
        </section>
      </aside>

      {confirmSend && (
        <div className="nc-confirm" role="dialog" aria-label="Confirm send">
          <h3>Send this campaign?</h3>
          <dl>
            <div><dt>Type</dt><dd>{type.replaceAll("_", " ")} · {priority}</dd></div>
            <div><dt>Audience</dt><dd>{audienceOptions.find((o) => o.value === audienceKind)?.label}{estimate ? ` (~${estimate.users} readers, ${estimate.devices} devices)` : ""}</dd></div>
            <div><dt>Channels</dt><dd>{channels.join(" + ")}</dd></div>
            <div><dt>When</dt><dd>Immediately</dd></div>
          </dl>
          <div>
            <button className="button" disabled={busy} onClick={() => submit("send")}>{busy ? "Sending…" : "Confirm send"}</button>
            <button className="button ghost" disabled={busy} onClick={() => setConfirmSend(false)}>Back</button>
          </div>
        </div>
      )}
    </div>
  );
}
