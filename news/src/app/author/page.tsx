import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import AvatarImg from "@/components/AvatarImg";
import FollowButton from "@/components/FollowButton";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { authorsDirectory, getFollowStatuses } from "@/lib/follows";
import { fetchSections } from "@/lib/queries";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Journalists & editors",
  description: "Meet the Good Morning Indian newsroom — follow the writers and desks you read.",
  path: "/author",
});

type Props = {
  searchParams: Promise<{ q?: string; desk?: string; role?: string; sort?: string; page?: string }>;
};

async function AuthorDirectory({ searchParams }: Props) {
  const params = await searchParams;
  const role =
    params.role === "journalist" || params.role === "editor"
      ? (params.role as "journalist" | "editor")
      : undefined;
  const sort = params.sort === "name" ? "name" : "recent";
  const page = Math.max(1, Number(params.page) || 1);
  const q = params.q ?? "";

  const [user, sections, result] = await Promise.all([
    getSessionUser(),
    fetchSections(),
    authorsDirectory({ q, desk: params.desk, role, sort, page }),
  ]);

  const statuses = await getFollowStatuses(
    user?.id,
    result.authors.map((a) => ({ targetType: "author" as const, targetId: a.slug })),
  );

  const href = (over: Record<string, string | undefined>) => {
    const merged = { q: q || undefined, desk: params.desk, role, sort, page: over.page ?? undefined, ...over };
    const qs = Object.entries(merged)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join("&");
    return `/author${qs ? `?${qs}` : ""}`;
  };

  const tabs = [
    { key: undefined, label: "All authors" },
    { key: "journalist", label: "Journalists" },
    { key: "editor", label: "Editors" },
  ] as const;

  return (
    <div className="interior single">
      <header className="dir-head">
        <p className="kicker">The newsroom</p>
        <h1>Journalists &amp; editors</h1>
        <p className="dek">
          Follow the people behind the bylines — their latest stories land in your feed and, if you
          like, your notifications.
        </p>
      </header>

      <nav className="desk-tabs" aria-label="Filter by role">
        {tabs.map((tab) => (
          <Link
            key={tab.label}
            href={href({ role: tab.key, page: undefined })}
            className={`tag${role === tab.key ? " solid" : ""}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      <form className="dir-filters" action="/author" method="get">
        {role && <input type="hidden" name="role" value={role} />}
        <input
          type="search"
          name="q"
          placeholder="Search by name…"
          defaultValue={q}
          aria-label="Search authors"
        />
        <select name="desk" defaultValue={params.desk ?? ""} aria-label="Filter by desk">
          <option value="">All desks</option>
          {(sections ?? []).map((section) => (
            <option key={section.slug} value={section.slug}>
              {section.name}
            </option>
          ))}
        </select>
        <select name="sort" defaultValue={sort} aria-label="Sort authors">
          <option value="recent">Recently active</option>
          <option value="name">Name A–Z</option>
        </select>
        <button type="submit" className="button">
          Apply
        </button>
      </form>

      {result.authors.length ? (
        <ul className="author-grid">
          {result.authors.map((author) => (
            <li key={author.slug} className="author-card">
              <Link href={`/author/${author.slug}`} className="author-card-photo">
                <AvatarImg
                  src={author.photo}
                  name={author.name}
                  avatarSeed={author.avatarSeed}
                  avatarStyle={author.avatarStyle}
                  className="avatar"
                  alt={author.name}
                />
              </Link>
              <div className="author-card-body">
                <h2>
                  <Link href={`/author/${author.slug}`}>{author.name}</Link>
                </h2>
                <p className="author-card-role">
                  {author.designation ?? (author.role === "journalist" ? "Journalist" : "Editor")}
                </p>
                {author.desks.length > 0 && (
                  <p className="author-card-desks">
                    {author.desks.map((desk, index) => (
                      <span key={desk.slug}>
                        {index > 0 && " · "}
                        <Link href={`/${desk.slug}`}>{desk.name}</Link>
                      </span>
                    ))}
                  </p>
                )}
                {author.bio && <p className="author-card-bio">{author.bio}</p>}
                <p className="author-card-meta">
                  {author.articleCount}{" "}
                  {author.articleCount === 1 ? "story" : "stories"} · {author.followers}{" "}
                  {author.followers === 1 ? "follower" : "followers"}
                </p>
                <FollowButton
                  targetType="author"
                  targetId={author.slug}
                  signedIn={Boolean(user)}
                  returnTo={href({})}
                  initial={statuses.get(`author:${author.slug}`)}
                  selfFollow={Boolean(user && author.userId === user.id)}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="side-note">No authors match — try a different name or desk.</p>
      )}

      {result.pages > 1 && (
        <nav className="pager" aria-label="Pagination">
          {page > 1 && (
            <Link href={href({ page: String(page - 1) })} className="tag">
              ← Newer
            </Link>
          )}
          <span>
            Page {result.page} of {result.pages}
          </span>
          {page < result.pages && (
            <Link href={href({ page: String(page + 1) })} className="tag">
              Older →
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

export default function AuthorsPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AuthorDirectory {...props} />
    </Suspense>
  );
}
