import Link from "next/link";
import dynamic from "next/dynamic";
import { getViewer, viewerCan } from "@/lib/access";
import { isEditorial } from "@/lib/roles";
import { audioStatus } from "@/lib/audio/service";
import { HeadphonesIcon, LockIcon } from "./AudioIcons";

// The player is a client bundle — loaded lazily so pages without audio never
// ship it.
const ArticleAudioPlayer = dynamic(() => import("./ArticleAudioPlayer"), {
  loading: () => <div className="audio-player audio-loading" aria-busy="true" />,
});

const fmtDuration = (sec: number) => {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `~${m}:${String(s).padStart(2, "0")}`;
};

// Server gate for article audio. Premium Plus members and editorial staff
// get the real player; other readers see a compact locked teaser only when
// narration actually exists — the lock sells the feature without leaking
// whether audio is ready behind the scenes.
export default async function ArticleAudioSlot({ slug }: { slug: string }) {
  const [viewer, status] = await Promise.all([getViewer(), audioStatus(slug)]);
  const entitled = viewerCan(viewer, "article-audio") || isEditorial(viewer.user?.role);

  if (entitled) {
    if (status.status === "none" || status.status === "failed") return null;
    return (
      <div className="story-audio">
        <ArticleAudioPlayer slug={slug} />
      </div>
    );
  }

  // Locked teaser — only when audio genuinely exists for this story. The
  // call-to-action follows the reader's tier: sign in when anonymous,
  // upgrade when on a paid-but-not-plus plan, subscribe when free.
  if (status.status === "ready" || status.status === "pending" || status.status === "processing") {
    return (
      <div className="audio-player audio-locked">
        <div className="audio-row">
          <span className="audio-fab is-locked" aria-hidden="true">
            <LockIcon className="audio-fab-icon" />
          </span>
          <div className="audio-row-text">
            <span className="audio-label">Listen to this article</span>
            <span className="audio-sub">
              <HeadphonesIcon className="audio-sub-icon" />
              {status.durationSec ? fmtDuration(status.durationSec) : "AI-generated narration"}
            </span>
          </div>
          <span className="audio-badge">Premium Plus</span>
        </div>
        <p className="audio-note">
          {viewer.user ? (
            <>
              This story has AI-generated narration.{" "}
              <Link href="/subscribe">
                {viewer.plan === "premium" ? "Upgrade to Premium Plus" : "Subscribe to Premium Plus"}
              </Link>{" "}
              to listen.
            </>
          ) : (
            <>
              This story has AI-generated narration. <Link href="/signin">Sign in</Link> or{" "}
              <Link href="/subscribe">subscribe to Premium Plus</Link> to listen.
            </>
          )}
        </p>
      </div>
    );
  }
  return null;
}
