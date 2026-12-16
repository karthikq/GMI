import type { Metadata } from "next";
import Link from "next/link";
import { ObjectId } from "mongodb";
import { Suspense } from "react";
import { Offline, PageSkeleton } from "@/components/States";
import ProfileHeader, { ReadingStatistics } from "@/components/profile/ProfileHeader";
import PremiumPlusTab from "@/components/profile/PremiumPlusTab";
import ProfileOverview from "@/components/profile/Overview";
import ProfileTabs, { type ProfileTabId } from "@/components/profile/ProfileTabs";
import PublishedStories from "@/components/profile/PublishedStories";
import ReadingHistory from "@/components/profile/ReadingHistory";
import SavedStories from "@/components/profile/SavedStories";
import {
  AccountQuickActions,
  FollowingSummary,
  NewsletterSummary,
  NewsroomQuickActions,
} from "@/components/profile/Sidebar";
import type { Article } from "@/lib/api";
import { getSections } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { profileImage } from "@/lib/avatar";
import { NEWSLETTERS } from "@/lib/newsletters";
import { isEditorial } from "@/lib/roles";
import { fetchStoryList } from "@/lib/analytics";
import { getViewer } from "@/lib/access";
import { fetchPlusDashboard, type PlusDashboard } from "@/lib/premiumPlus";
import { pendingCount } from "@/lib/reviewService";
import { myFollows } from "@/lib/follows";
import { fetchArticlesBySlugs, fetchSubscriberLetters } from "@/lib/queries";
import {
  getReaderStats,
  getRecentReadSlugs,
  getSavedSlugs,
  listReadArticles,
  listSavedArticles,
} from "@/lib/reading";

export const metadata: Metadata = { title: "Your profile", robots: { index: false, follow: false } };

const joinedFormat = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
});

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

// Signed-out readers get a sign-in prompt instead of the dashboard — no
// sample data is shown for a real account surface.
function GuestProfile() {
  return (
    <div className="guest-profile">
      <p className="kicker">Reader profile</p>
      <h1>Your reading, all in one place</h1>
      <p className="dek">
        Sign in to see your saved stories, reading history, the desks and writers you follow,
        and your newsletters.
      </p>
      <p className="guest-actions">
        <Link href="/signin?next=/profile" className="button">
          Sign in
        </Link>
        <Link href="/" className="button outline">
          Keep reading
        </Link>
      </p>
    </div>
  );
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function ProfileContent({ searchParams }: Props) {
  const raw = await searchParams;
  const param = (key: string) => {
    const value = raw[key];
    return typeof value === "string" ? value : "";
  };

  const [sections, user, viewer] = await Promise.all([
    getSections(),
    getSessionUser(),
    getViewer(),
  ]);
  if (!sections) return <Offline />;
  if (!user) return <GuestProfile />;

  const userId = new ObjectId(user.id);
  const editorial = isEditorial(user.role);
  // The Premium Plus tab follows the effective plan — an expired mandate
  // resolves to free and the tab disappears with it.
  const isPlus = viewer.user?.id === user.id && viewer.plan === "premium-plus";

  const q = param("q").trim().slice(0, 80);
  const desk = param("desk");
  const sort = param("sort") === "oldest" ? "oldest" : "new";
  const status = param("status");
  const page = Math.max(1, Math.floor(Number(param("page"))) || 1);

  const tabParam = param("tab");
  const tab: ProfileTabId =
    tabParam === "saved"
      ? "saved"
      : tabParam === "history"
        ? "history"
        : tabParam === "stories" && editorial
          ? "stories"
          : tabParam === "plus" && isPlus
            ? "plus"
            : "overview";

  // Every tab needs the stat row and the sidebar summaries; the tab's own
  // article list is only fetched for the section being viewed.
  const [stats, mine, letterIds] = await Promise.all([
    getReaderStats(userId),
    myFollows(user.id),
    fetchSubscriberLetters(user.email),
  ]);

  const deskNames = new Map(sections.map((section) => [section.slug, section.name]));
  const followedDesks = mine.desks
    .filter((slug) => deskNames.has(slug))
    .map((slug) => ({ slug, name: deskNames.get(slug) as string }));
  const journalists = mine.authors.filter((author) => author.role === "journalist").length;
  const subscribed = NEWSLETTERS.filter((letter) => letterIds.includes(letter.id));

  let overview: { saved: Article[]; recent: Article[] } | null = null;
  let savedResult: Awaited<ReturnType<typeof listSavedArticles>> | null = null;
  let historyResult: Awaited<ReturnType<typeof listReadArticles>> | null = null;
  let stories: Awaited<ReturnType<typeof fetchStoryList>> | null = null;
  let plusDashboard: PlusDashboard | null = null;

  if (tab === "overview") {
    const [savedSlugs, readSlugs] = await Promise.all([
      getSavedSlugs(userId, 4),
      getRecentReadSlugs(userId, 5),
    ]);
    const [saved, recent] = await Promise.all([
      fetchArticlesBySlugs(savedSlugs),
      fetchArticlesBySlugs(readSlugs),
    ]);
    overview = { saved, recent };
  } else if (tab === "saved") {
    savedResult = await listSavedArticles(userId, { q, desk, sort, page });
  } else if (tab === "history") {
    historyResult = await listReadArticles(userId, { q, desk, page, per: 20 });
  } else if (tab === "plus") {
    plusDashboard = await fetchPlusDashboard(user.id);
  } else {
    stories = await fetchStoryList(user.id);
  }

  const badge = editorial
    ? user.role[0].toUpperCase() + user.role.slice(1)
    : user.plan === "premium" || user.plan === "premium-plus"
      ? "Premium member"
      : user.googleId
        ? "Google account"
        : "Reader account";

  // Location only shows when the reader filled it in on their profile —
  // there is no location sharing beyond the fields they set themselves.
  const location = [...new Set([user.state, user.country].filter(Boolean))].join(", ");

  return (
    <>
      <ProfileHeader
        name={user.name}
        initials={initialsOf(user.name)}
        image={profileImage(user)}
        bio={user.bio}
        location={location || undefined}
        memberSince={joinedFormat.format(user.createdAt)}
        badge={badge}
      />

      <ReadingStatistics
        storiesRead={stats.storiesRead}
        saved={stats.saved}
        streak={stats.streak}
        desks={mine.desks.length}
        sportsBadges={user.sportsPredictionBadges?.length ?? 0}
      />

      <ProfileTabs active={tab} canPublish={editorial} isPlus={isPlus} />

      {tab === "overview" && overview ? (
        <div className="interior profile-interior">
          <ProfileOverview saved={overview.saved} recent={overview.recent} />
          <aside className="sidebar">
            <NewsroomQuickActions
              role={user.role}
              pendingApprovals={
                editorial
                  ? await pendingCount({
                      id: user.id,
                      role: user.role,
                      desks: user.desks,
                    })
                  : 0
              }
            />
            <FollowingSummary
              desks={followedDesks.slice(0, 6)}
              journalists={journalists}
              editors={mine.authors.length - journalists}
              moreDesks={Math.max(0, followedDesks.length - 6)}
            />
            <NewsletterSummary
              total={subscribed.length}
              items={subscribed.slice(0, 3).map((letter) => ({
                id: letter.id,
                name: letter.name,
                cadence: letter.cadence,
                premium: letter.premium,
              }))}
            />
            <AccountQuickActions />
          </aside>
        </div>
      ) : null}

      {tab === "saved" && savedResult ? (
        <SavedStories result={savedResult} sections={sections} q={q} desk={desk} sort={sort} />
      ) : null}

      {tab === "history" && historyResult ? (
        <ReadingHistory result={historyResult} sections={sections} q={q} desk={desk} />
      ) : null}

      {tab === "plus" && plusDashboard ? (
        <PremiumPlusTab dashboard={plusDashboard} user={user} />
      ) : null}

      {tab === "stories" && stories ? (
        <PublishedStories
          stories={stories}
          status={status}
          q={q}
          page={page}
          analytics={editorial}
        />
      ) : null}
    </>
  );
}

export default function ProfilePage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfileContent {...props} />
    </Suspense>
  );
}
