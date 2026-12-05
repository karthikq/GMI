"use client";

// Admin controls for author-follow notifications: global switch, cooldown,
// per-reader daily cap, per-author mute and failed-job retry. Purely
// presentational state — every action goes through a server action that
// revalidates the page.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  retryFailedFollowJobs,
  saveFollowSettings,
  toggleAuthorNotify,
} from "@/app/actions";

export default function AuthorFollowsPanel({
  settings,
  topJournalists,
  topEditors,
}: {
  settings: { enabled: boolean; cooldownMinutes: number; authorPushDailyLimit: number };
  topJournalists: { slug: string; name: string; followers: number; notificationsMuted: boolean }[];
  topEditors: { slug: string; name: string; followers: number; notificationsMuted: boolean }[];
}) {
  const [pending, start] = useTransition();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [cooldown, setCooldown] = useState(String(settings.cooldownMinutes));
  const [limit, setLimit] = useState(String(settings.authorPushDailyLimit));
  const [note, setNote] = useState("");
  const router = useRouter();

  const run = (fn: () => Promise<{ error?: string } | { ok: true }>) =>
    start(async () => {
      setNote("");
      const result = await fn();
      if ("error" in result && result.error) setNote(result.error);
      router.refresh();
    });

  const authorRow = (author: { slug: string; name: string; followers: number; notificationsMuted: boolean }) => (
    <li key={author.slug}>
      <div>
        <strong>{author.name}</strong>
        <small className="kicker muted">
          {author.followers} {author.followers === 1 ? "follower" : "followers"}
        </small>
      </div>
      <button
        type="button"
        className="button ghost small"
        disabled={pending}
        onClick={() =>
          run(() =>
            toggleAuthorNotify(author.slug, !author.notificationsMuted).then((r) =>
              "error" in r ? r : { ok: true as const },
            ),
          )
        }
      >
        {author.notificationsMuted ? "Unmute" : "Mute"}
      </button>
    </li>
  );

  return (
    <div className="nc-follow-controls">
      <form
        className="nc-filter"
        onSubmit={(event) => {
          event.preventDefault();
          run(() =>
            saveFollowSettings({
              enabled,
              cooldownMinutes: Number(cooldown) || 0,
              authorPushDailyLimit: Number(limit) || 0,
            }).then((r) => ("error" in r ? r : { ok: true as const })),
          );
        }}
      >
        <label className="follow-menu-item" style={{ gap: 8 }}>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          Author &amp; desk follow notifications on
        </label>
        <label>
          Cooldown per author (min)
          <input
            type="number"
            min={0}
            max={10080}
            value={cooldown}
            onChange={(event) => setCooldown(event.target.value)}
          />
        </label>
        <label>
          Author pushes / reader / day
          <input
            type="number"
            min={0}
            max={50}
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
        </label>
        <button type="submit" className="button ghost small" disabled={pending}>
          Save controls
        </button>
      </form>
      {note && (
        <p className="form-note error" role="status">
          {note}
        </p>
      )}

      <div className="admin-grid">
        <section className="side-block">
          <h2 className="rule-heading">Most followed journalists</h2>
          {topJournalists.length ? (
            <ul className="nc-minilist">{topJournalists.map(authorRow)}</ul>
          ) : (
            <p className="side-note">No followers yet.</p>
          )}
        </section>
        <section className="side-block">
          <h2 className="rule-heading">Most followed editors</h2>
          {topEditors.length ? (
            <ul className="nc-minilist">{topEditors.map(authorRow)}</ul>
          ) : (
            <p className="side-note">No followers yet.</p>
          )}
        </section>
      </div>

      <section className="side-block">
        <h2 className="rule-heading">Failed publish jobs</h2>
        <p className="side-note">
          Retries requeue failed <code>article-notify</code> jobs. The fan-out is idempotent, so a
          retry never duplicates a notification that already went out.
        </p>
        <button
          type="button"
          className="button ghost small"
          disabled={pending}
          onClick={() => run(() => retryFailedFollowJobs())}
        >
          Retry failed jobs
        </button>
      </section>
    </div>
  );
}
