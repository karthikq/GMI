import type { Metadata } from "next";
import Link from "next/link";
import { getSectionTree } from "@/lib/api";
import WebStoryFilters from "@/components/WebStoryFilters";
import { listWebStories, type WebStory } from "@/lib/webStories";

export const metadata: Metadata = {
  title: "Web Stories",
  description: "Visual, swipeable stories from Good Morning Indian.",
  alternates: { canonical: "/web-stories" },
};

type Props = { searchParams: Promise<{ desk?: string; page?: string }> };

function StoryCard({ story }: { story: WebStory }) {
  return (
    <article className="web-story-card">
      <Link href={`/web-stories/${story.slug}/view`} aria-label={`Read ${story.title}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={story.posters.portrait}
          alt={story.title}
          width="1080"
          height="1920"
          loading="lazy"
        />
        <span className="web-story-card-label">Web Story</span>
        <span className="web-story-card-copy">
          <span className="kicker">{story.deskSlug}</span>
          <strong>{story.title}</strong>
          <span className="web-story-card-meta">
            {story.slides.length} slides · {story.publishedAt ? new Date(story.publishedAt).toLocaleDateString("en-IN") : ""}
          </span>
        </span>
      </Link>
    </article>
  );
}

export default async function WebStoriesPage({ searchParams }: Props) {
  const params = await searchParams;
  const desk = typeof params.desk === "string" ? params.desk : "";
  const page = Math.max(1, Number(params.page) || 1);
  const [latest, featured, trending, sections] = await Promise.all([
    listWebStories({ publicOnly: true, desk: desk || undefined, page, limit: 12, sort: "newest" }),
    listWebStories({ publicOnly: true, desk: desk || undefined, page: 1, limit: 6, sort: "newest" }),
    listWebStories({ publicOnly: true, desk: desk || undefined, page: 1, limit: 6, sort: "views" }),
    getSectionTree(),
  ]);
  const featureRows = featured.stories.filter((story) => story.featured);
  return (
    <div className="web-stories-index">
      <header className="page-head web-stories-heading">
        <p className="kicker">Good Morning Indian · Visual journalism</p>
        <h1>Web Stories</h1>
        <p>Swipe through the facts, context and stories shaping the day.</p>
      </header>
      <WebStoryFilters sections={sections ?? []} desk={desk} />
      {featureRows.length > 0 && (
        <section className="web-story-section">
          <div className="section-head"><h2>Featured stories</h2></div>
          <div className="web-story-grid">{featureRows.map((story) => <StoryCard key={story.id} story={story} />)}</div>
        </section>
      )}
      {!desk && trending.stories.length > 0 && (
        <section className="web-story-section">
          <div className="section-head"><h2>Trending now</h2></div>
          <div className="web-story-grid">{trending.stories.map((story) => <StoryCard key={story.id} story={story} />)}</div>
        </section>
      )}
      <section className="web-story-section">
        <div className="section-head"><h2>{desk ? `${desk.replace(/-/g, " ")} stories` : "Latest stories"}</h2></div>
        {latest.stories.length ? (
          <div className="web-story-grid">{latest.stories.map((story) => <StoryCard key={story.id} story={story} />)}</div>
        ) : (
          <p className="side-note">No Web Stories have been published here yet.</p>
        )}
        {latest.pages > 1 && (
          <nav className="web-story-pagination" aria-label="Stories pages">
            {page > 1 && <Link href={`/web-stories?${desk ? `desk=${encodeURIComponent(desk)}&` : ""}page=${page - 1}`}>← Newer</Link>}
            <span>Page {page} of {latest.pages}</span>
            {page < latest.pages && <Link href={`/web-stories?${desk ? `desk=${encodeURIComponent(desk)}&` : ""}page=${page + 1}`}>Older →</Link>}
          </nav>
        )}
      </section>
    </div>
  );
}
