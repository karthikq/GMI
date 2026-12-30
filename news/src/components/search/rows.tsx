// Search result rows — plain components shared by the server-rendered page
// and client-side "load more" appends. No server-only imports allowed here.
import Link from "next/link";
import { ArticleImage, firstArticleAuthor, shortArticleAuthor } from "@/components/ArticleCard";
import AvatarImg from "@/components/AvatarImg";
import FollowButton, { type InitialFollow } from "@/components/FollowButton";
import SaveButton from "@/components/SaveButton";
import type { AuthorCard } from "@/lib/follows";
import type { DeskHit, SearchHit } from "@/lib/search";
import { authorSlug, initials } from "@/lib/text";
import Highlight from "./Highlight";

export function ArticleResult({
  article,
  terms,
  saved,
  signedIn,
}: {
  article: SearchHit;
  terms: string[];
  saved?: boolean;
  signedIn: boolean;
}) {
  const href = `/article/${article.slug}`;
  return (
    <article className="srch-hit news-article-card">
      <Link href={href} className="srch-hit-image" tabIndex={-1} aria-hidden="true">
        <ArticleImage article={article} />
      </Link>
      <div className="srch-hit-body">
        <Link href={`/${article.section}`} className="kicker news-article-kicker">
          {article.subsectionName ?? article.sectionName}
        </Link>
        <h3 className="srch-hit-title news-article-title">
          <Link href={href}>
            <Highlight text={article.title} terms={terms} />
          </Link>
        </h3>
        {article.excerpt && (
          <p className="srch-hit-excerpt news-card-excerpt">
            <Highlight text={article.excerpt} terms={terms} />
          </p>
        )}
        <div className="srch-hit-foot article-card-meta-row">
          <p className="meta article-card-meta" title={`By ${article.author} · ${article.ago} · ${article.readMinutes} min read`}>
            By <Link href={`/author/${authorSlug(firstArticleAuthor(article.author))}`}>{shortArticleAuthor(article.author)}</Link>
            {" · "}{article.ago} · {article.readMinutes} min read
          </p>
          <SaveButton
            slug={article.slug}
            section={article.section}
            initialSaved={Boolean(saved)}
            signedIn={signedIn}
            compact
          />
        </div>
      </div>
    </article>
  );
}

export function PersonResult({
  person,
  signedIn,
  follow,
  viewerId,
  returnTo,
}: {
  person: AuthorCard;
  signedIn: boolean;
  follow?: InitialFollow;
  viewerId?: string;
  returnTo: string;
}) {
  const href = `/author/${person.slug}`;
  return (
    <li className="srch-person">
      <Link href={href} className="srch-person-photo" tabIndex={-1} aria-hidden="true">
        {person.avatarSeed ? (
          <AvatarImg
            src={person.photo}
            name={person.name}
            avatarSeed={person.avatarSeed}
            avatarStyle={person.avatarStyle}
            className="avatar"
            alt=""
          />
        ) : person.photo ? (
          <AvatarImg src={person.photo} className="avatar" alt="" />
        ) : (
          <span className="avatar">{initials(person.name)}</span>
        )}
      </Link>
      <div className="srch-person-body">
        <h3>
          <Link href={href}>{person.name}</Link>
        </h3>
        <p className="srch-person-role">
          {person.designation ?? (person.role === "journalist" ? "Journalist" : "Editor")}
          {person.desks.length > 0 ? ` · ${person.desks[0].name}` : ""}
        </p>
        {person.bio && <p className="srch-person-bio">{person.bio}</p>}
        <p className="srch-person-meta">
          {person.articleCount} {person.articleCount === 1 ? "story" : "stories"}
          {person.followers > 0 &&
            ` · ${person.followers} ${person.followers === 1 ? "follower" : "followers"}`}
        </p>
      </div>
      <div className="srch-person-actions">
        <FollowButton
          targetType="author"
          targetId={person.slug}
          signedIn={signedIn}
          returnTo={returnTo}
          initial={follow}
          selfFollow={Boolean(viewerId && person.userId === viewerId)}
        />
        <Link href={href} className="srch-view">
          View profile
        </Link>
      </div>
    </li>
  );
}

export function DeskResult({
  desk,
  signedIn,
  follow,
  returnTo,
}: {
  desk: DeskHit;
  signedIn: boolean;
  follow?: InitialFollow;
  returnTo: string;
}) {
  const href = `/${desk.slug}`;
  return (
    <li className="srch-person srch-desk">
      <Link href={href} className="srch-desk-icon" tabIndex={-1} aria-hidden="true">
        {initials(desk.name)}
      </Link>
      <div className="srch-person-body">
        <h3>
          <Link href={href}>{desk.name}</Link>
        </h3>
        {desk.blurb && <p className="srch-person-bio">{desk.blurb}</p>}
        <p className="srch-person-meta">
          {desk.articleCount} {desk.articleCount === 1 ? "story" : "stories"}
        </p>
      </div>
      <div className="srch-person-actions">
        <FollowButton
          targetType="desk"
          targetId={desk.slug}
          signedIn={signedIn}
          returnTo={returnTo}
          initial={follow}
        />
        <Link href={href} className="srch-view">
          View desk
        </Link>
      </div>
    </li>
  );
}
