import Link from "next/link";
import dynamic from "next/dynamic";
import { getViewer, viewerCan } from "@/lib/access";
import { isEditorial } from "@/lib/roles";
import { audioStatus } from "@/lib/audio/service";

// The player is a client bundle — loaded lazily so pages without audio never
// ship it.
const ArticleAudioPlayer = dynamic(() => import("./ArticleAudioPlayer"), {
  loading: () => <div className="audio-player audio-loading" aria-busy="true" />,
});

// Server gate for article audio. Premium Plus members and editorial staff
// get the real player; other readers see a compact locked teaser only when
// narration actually exists — the lock sells the feature without leaking
// whether audio is ready behind the scenes.
export default async function ArticleAudioSlot({ slug }: { slug: string }) {
  const [viewer, status] = await Promise.all([getViewer(), audioStatus(slug)]);
  const entitled = viewerCan(viewer, "article-audio") || isEditorial(viewer.user?.role);

  if (entitled) {
    if (status.status === "none") return null;
    return (
      <div className="story-audio">
        <ArticleAudioPlayer slug={slug} />
      </div>
    );
  }

  // Locked teaser — only when audio genuinely exists for this story.
  if (status.status === "ready" || status.status === "pending" || status.status === "processing") {
    return (
      <div className="audio-player audio-locked">
        <span className="audio-badge">Premium Plus</span>
        <p className="audio-note">
          This story has AI-generated narration.{" "}
          <Link href="/subscribe">Upgrade to Premium Plus</Link> to listen.
        </p>
      </div>
    );
  }
  return null;
}
