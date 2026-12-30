"use client";

// Reader notification preferences on the profile page: category toggles for
// in-app and browser push, desk follows, frequency mode, quiet hours and the
// browser push on/off switch. Loads/saves via /api/notification-preferences.
import {
  clearPromptDismissed,
  hasActiveSubscription,
  installId,
  isInstalledPwa,
  isIos,
  permissionState,
  subscribe,
  unsubscribe,
} from "@/lib/pushClient";
import { useEffect, useState } from "react";

type CategoryPref = { inapp: boolean; push: boolean };
type Prefs = {
  channels: { inapp: boolean; push: boolean };
  categories: Record<string, CategoryPref>;
  desks: string[];
  frequency: "essential" | "balanced" | "frequent";
  quietHours: { enabled: boolean; start: string; end: string; timeZone: string };
  pushDailyLimit: number;
  articleComments: boolean;
};

const CATEGORIES: { id: string; label: string; hint?: string }[] = [
  { id: "breaking", label: "Breaking news" },
  { id: "morningBriefing", label: "Morning briefing" },
  { id: "eveningRoundup", label: "Evening roundup" },
  { id: "deskUpdates", label: "Favourite desk updates" },
  { id: "trending", label: "Trending articles" },
  { id: "recommended", label: "Recommended for you" },
  { id: "markets", label: "Market updates" },
  { id: "newsletters", label: "Newsletter reminders" },
  { id: "bookmarkUpdates", label: "Bookmarked article updates" },
  { id: "editorialPicks", label: "Editorial picks" },
  { id: "announcements", label: "Announcements" },
  { id: "promotional", label: "Promotions and offers", hint: "Off by default" },
];

const FREQUENCIES: { id: Prefs["frequency"]; label: string }[] = [
  { id: "essential", label: "Essential only" },
  { id: "balanced", label: "Balanced" },
  { id: "frequent", label: "Frequent" },
];

export default function NotificationPrefs({
  desks,
  editable,
  canManageArticleComments = false,
}: {
  desks: { slug: string; name: string }[];
  editable: boolean;
  canManageArticleComments?: boolean;
}) {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [pushOn, setPushOn] = useState<boolean | null>(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const anonId = installId();
    (async () => {
      try {
        const res = await fetch(`/api/notification-preferences?anonId=${encodeURIComponent(anonId)}`, {
          credentials: "same-origin",
        });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { preferences: Prefs };
          setPrefs(data.preferences);
        }
      } catch { /* preferences stay hidden if they can't load */ }
      if (!cancelled && permissionState() !== "granted") setPushOn(false);
      if (!cancelled && permissionState() === "granted") {
        try {
          const active = await hasActiveSubscription();
          if (!cancelled) setPushOn(active);
        } catch {
          if (!cancelled) {
            setPushOn(false);
            setStatus(
              "Couldn't verify this device's notification subscription. Turn notifications on to reconnect it.",
            );
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(patch: Record<string, unknown>) {
    if (!prefs) return;
    setSaving(true);
    const res = await fetch(`/api/notification-preferences?anonId=${encodeURIComponent(installId())}`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { preferences: Prefs };
      setPrefs(data.preferences);
      setStatus("Saved.");
    } else {
      setStatus("Couldn't save — try again.");
    }
    setSaving(false);
    window.setTimeout(() => setStatus(""), 2500);
  }

  async function togglePush(enable: boolean) {
    setStatus("");
    if (enable) {
      const result = await subscribe();
      if ("error" in result) {
        setStatus(result.error);
        return;
      }
      clearPromptDismissed();
      setPushOn(true);
      setStatus("Browser notifications enabled.");
    } else {
      await unsubscribe();
      setPushOn(false);
      setStatus("Browser notifications disabled on this device.");
    }
    window.setTimeout(() => setStatus(""), 3000);
  }

  function toggleCategory(id: string, channel: "inapp" | "push", value: boolean) {
    if (!prefs) return;
    const categories = { ...prefs.categories, [id]: { ...prefs.categories[id], [channel]: value } };
    setPrefs({ ...prefs, categories });
    save({ categories });
  }

  function toggleDesk(slug: string, on: boolean) {
    if (!prefs) return;
    const desksNext = on ? [...new Set([...prefs.desks, slug])] : prefs.desks.filter((d) => d !== slug);
    setPrefs({ ...prefs, desks: desksNext });
    save({ desks: desksNext });
  }

  const iosNeedsInstall = isIos() && !isInstalledPwa();

  return (
    <div id="notifications" className="notifprefs">
      <div className="notifprefs-row">
        <span>
          <strong>Browser notifications on this device</strong>
          <em>
            {pushOn === null
              ? "Checking…"
              : pushOn
                ? "Enabled"
                : iosNeedsInstall
                  ? "Install the app to enable"
                  : "Disabled"}
          </em>
        </span>
        <button
          className="button ghost small"
          disabled={!editable || pushOn === null || (iosNeedsInstall && !pushOn)}
          onClick={() => togglePush(!pushOn)}
        >
          {pushOn ? "Turn off" : "Turn on"}
        </button>
      </div>
      <p className="side-note">
        Browser push and in-app notifications are separate. Notifications enabled for the in-app
        channel still appear in your Notifications page and the bell.
      </p>
      {iosNeedsInstall && (
        <p className="side-note">
          On iPhone and iPad: Share → <strong>Add to Home Screen</strong>, open the installed app,
          then enable notifications.
        </p>
      )}
      {permissionState() === "denied" && (
        <p className="side-note">
          Notifications are blocked in your browser — enable them in site settings, then return here.
        </p>
      )}

      {prefs && (
        <>
          <ul className="profile-prefs notifprefs-cats">
            {CATEGORIES.map((cat) => (
              <li key={cat.id}>
                <span className="notifprefs-cat">
                  <strong>{cat.label}</strong>
                  {cat.hint && <em>{cat.hint}</em>}
                </span>
                <span className="notifprefs-toggles">
                  <label title="In-app inbox">
                    <input
                      type="checkbox"
                      checked={prefs.categories[cat.id]?.inapp ?? true}
                      disabled={!editable || saving}
                      onChange={(e) => toggleCategory(cat.id, "inapp", e.target.checked)}
                    />
                    In-app
                  </label>
                  <label title="Browser push">
                    <input
                      type="checkbox"
                      checked={prefs.categories[cat.id]?.push ?? false}
                      disabled={!editable || saving}
                      onChange={(e) => toggleCategory(cat.id, "push", e.target.checked)}
                    />
                    Push
                  </label>
                </span>
              </li>
            ))}
          </ul>

          {canManageArticleComments && (
            <>
              <h3 className="notifprefs-sub">Article engagement</h3>
              <div className="notifprefs-row">
                <span>
                  <strong>Comments on your articles</strong>
                  <em>Receive notifications when readers comment on your published articles.</em>
                  <em>
                    Notifications will appear only in your Notifications tab. No browser push
                    notifications, emails or pop-up alerts will be sent.
                  </em>
                </span>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.articleComments ?? false}
                    disabled={!editable || saving}
                    onChange={(event) => {
                      const articleComments = event.target.checked;
                      setPrefs({ ...prefs, articleComments });
                      save({ articleComments });
                    }}
                  />
                  On
                </label>
              </div>
            </>
          )}

          {desks.length > 0 && (
            <>
              <h3 className="notifprefs-sub">Desks you follow</h3>
              <ul className="notifprefs-desks">
                {desks.map((desk) => (
                  <li key={desk.slug}>
                    <button
                      className={prefs.desks.includes(desk.slug) ? "tag solid" : "tag"}
                      disabled={!editable || saving}
                      onClick={() => toggleDesk(desk.slug, !prefs.desks.includes(desk.slug))}
                    >
                      {desk.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="notifprefs-sub">How often</h3>
          <div className="notifprefs-freq">
            {FREQUENCIES.map((f) => (
              <button
                key={f.id}
                className={prefs.frequency === f.id ? "active" : ""}
                disabled={!editable || saving}
                onClick={() => { setPrefs({ ...prefs, frequency: f.id }); save({ frequency: f.id }); }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <h3 className="notifprefs-sub">Quiet hours</h3>
          <div className="notifprefs-quiet">
            <label>
              <input
                type="checkbox"
                checked={prefs.quietHours.enabled}
                disabled={!editable || saving}
                onChange={(e) => {
                  const quietHours = { ...prefs.quietHours, enabled: e.target.checked };
                  setPrefs({ ...prefs, quietHours });
                  save({ quietHours });
                }}
              />
              Pause non-urgent notifications
            </label>
            <span className="notifprefs-times">
              <input
                type="time"
                value={prefs.quietHours.start}
                disabled={!editable || saving || !prefs.quietHours.enabled}
                onChange={(e) => {
                  const quietHours = { ...prefs.quietHours, start: e.target.value };
                  setPrefs({ ...prefs, quietHours });
                }}
                onBlur={() => save({ quietHours: prefs.quietHours })}
              />
              to
              <input
                type="time"
                value={prefs.quietHours.end}
                disabled={!editable || saving || !prefs.quietHours.enabled}
                onChange={(e) => {
                  const quietHours = { ...prefs.quietHours, end: e.target.value };
                  setPrefs({ ...prefs, quietHours });
                }}
                onBlur={() => save({ quietHours: prefs.quietHours })}
              />
            </span>
          </div>
          <p className="side-note">
            Account and security notices always arrive; quiet hours and limits only hold back the
            rest.
          </p>
        </>
      )}
      {!prefs && editable === false && (
        <p className="side-note">Sign in or enable notifications to manage preferences.</p>
      )}
      {status && <p className="side-note">{status}</p>}
    </div>
  );
}
