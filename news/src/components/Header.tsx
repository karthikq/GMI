import Link from "next/link";
import { Suspense } from "react";
import { getServerI18n } from "@/i18n/server";
import { getEdition, getMarkets, getNavSections, getTicker } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { profileImage } from "@/lib/avatar";
import { marketSlug } from "@/lib/markets";
import { PLANS } from "@/lib/plans";
import { pendingCount } from "@/lib/reviewService";
import { isEditorial } from "@/lib/roles";
import AccountMenu from "./AccountMenu";
import LiveWeather from "./LiveWeather";
import MastheadLogo from "./MastheadLogo";
import MobileMenu from "./MobileMenu";
import NavLinks from "./NavLinks";
import NotificationBell from "./NotificationBell";
import ThemeToggle from "./ThemeToggle";

async function EditionLeft() {
  const edition = await getEdition();
  if (!edition) return null;
  return (
    <>
      <strong>{edition.name}</strong>
      <span>{edition.date}</span>
      <span>
        Updated {edition.updated} · {edition.stories} stories
      </span>
    </>
  );
}

async function EditionRight() {
  const edition = await getEdition();
  if (!edition) return null;
  const market = edition.market;
  const up = (market?.change ?? 0) >= 0;
  return (
    <>
      <LiveWeather fallback={edition.weather} />
      {market && (
        <span>
          {market.name} {market.value}{" "}
          {market.change == null ? (
            "—"
          ) : (
            <b className={up ? "up" : "down"}>
              {up ? "▲" : "▼"} {Math.abs(market.change)}%
            </b>
          )}
        </span>
      )}
    </>
  );
}

function SignInLink({ label }: { label: string }) {
  return (
    <Link href="/signin" className="topbar-signin">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {label}
    </Link>
  );
}

async function AccountLink({ signInLabel }: { signInLabel: string }) {
  const user = await getSessionUser();
  if (!user) return <SignInLink label={signInLabel} />;
  return (
    <AccountMenu
      name={user.name}
      email={user.email}
      image={profileImage(user)}
      variant="topbar"
    />
  );
}

async function BellSlot() {
  const user = await getSessionUser();
  return <NotificationBell signedIn={!!user} />;
}

async function NavAccount() {
  const user = await getSessionUser();
  const plan = PLANS.find((p) => p.id === user?.plan) ?? PLANS[0];
  const editorial = isEditorial(user?.role);
  const reviewer = user?.role === "admin" || user?.role === "editor";
  const pendingApprovals =
    user && reviewer
      ? await pendingCount({
          id: user.id,
          role: user.role,
          desks: user.desks,
        }).catch(() => 0)
      : 0;
  return (
    <AccountMenu
      name={user?.name}
      email={user?.email}
      image={user ? profileImage(user) : undefined}
      variant="nav"
      role={user?.role}
      isEditorial={editorial}
      canReview={reviewer}
      pendingApprovals={pendingApprovals}
      canViewAnalytics={editorial}
      canViewSubscribers={user?.role === "admin"}
      canManageLayouts={user?.role === "admin"}
      canManageNewsletters={user?.role === "admin"}
      canNotifyCentre={user?.role === "admin"}
      plan={
        user
          ? {
              name: plan.name,
              price: plan.price,
              term: plan.term,
              paid: plan.amount > 0,
              status: user.subscription?.status,
            }
          : undefined
      }
    />
  );
}

const isPaidPlan = (plan?: string) => !!plan && plan !== "free";

async function SubscribeLink({ label }: { label: string }) {
  const user = await getSessionUser();
  if (isPaidPlan(user?.plan)) return null;
  return (
    <Link href="/subscribe" className="button">
      {label}
    </Link>
  );
}

async function EditorialLink({ label }: { label: string }) {
  const user = await getSessionUser();
  if (!isEditorial(user?.role)) return null;
  return (
    <li>
      <Link href="/write">{label}</Link>
    </li>
  );
}

async function Sections() {
  const sections = await getNavSections();
  return <NavLinks sections={sections ?? []} />;
}

async function MobileNav() {
  const [sections, user] = await Promise.all([getNavSections(), getSessionUser()]);
  return (
    <MobileMenu
      sections={sections ?? []}
      canWrite={isEditorial(user?.role)}
      signedIn={!!user}
      subscribed={isPaidPlan(user?.plan)}
    />
  );
}

async function Ticker({ liveLabel, latestLabel }: { liveLabel: string; latestLabel: string }) {
  const items = await getTicker();
  if (!items?.length) return null;
  // "Live" only when a breaking-flagged story is in the strip.
  const live = items.some((item) => item.live);
  // The list is rendered twice so the scroll loops without a gap.
  const loop = [...items, ...items];
  return (
    <div className="ticker">
      <div className="container ticker-inner">
        <span className={`ticker-label${live ? "" : " latest"}`}>
          {live && <i aria-hidden="true" />} {live ? liveLabel : latestLabel}
        </span>
        <div className="ticker-window">
          <ul className="ticker-track">
            {loop.map((item, index) => (
              <li key={index} aria-hidden={index >= items.length}>
                <time>{item.time}</time>
                <Link href={`/article/${item.slug}`} tabIndex={index >= items.length ? -1 : 0}>
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

async function Markets({ label, delayedLabel }: { label: string; delayedLabel: string }) {
  const markets = await getMarkets();
 
  
  if (!markets?.length) return null;
  // The list is rendered twice so the scroll loops without a gap.
  const loop = [...markets, ...markets];
  return (
    <div className="ticker ticker-markets">
      <div className="container ticker-inner">
        <Link href="/markets" className="ticker-label">
          {label}
        </Link>
        <div className="ticker-window">
          <ul className="ticker-track">
            {loop.map((market, index) => (
              <li key={index} aria-hidden={index >= markets.length}>
                <Link
                  href={`/markets/${marketSlug(market.name)}`}
                  className="market-link"
                  tabIndex={index >= markets.length ? -1 : 0}
                >
                  {market.name}
                  <span className="market-value">{market.value}</span>
                  {market.change == null ? (
                    <span className="market-change">—</span>
                  ) : (
                    <span className={market.change >= 0 ? "market-change up" : "market-change down"}>
                      {market.change >= 0 ? "▲" : "▼"} {Math.abs(market.change).toFixed(2)}%
                    </span>
                  )}
                  {market.stale && <span className="market-stale">{delayedLabel}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default async function Header() {
  const { language, i18n } = await getServerI18n(["navigation", "common", "search"]);
  const tNav = i18n.getFixedT(language, "navigation");
  const tCommon = i18n.getFixedT(language, "common");
  const tSearch = i18n.getFixedT(language, "search");
  return (
    <>
      <header>
        <div className="topbar">
          <div className="container topbar-inner">
            <ul className="topbar-links">
              <li>
                <Link href="/">{tNav("nav.todayEdition")}</Link>
              </li>
              <li>
                <Link href="/newsletters">{tNav("nav.newsletters")}</Link>
              </li>
              <li>
                <Link href="/search">{tNav("nav.searchArchive")}</Link>
              </li>
              <li>
                <Link href="/profile">{tNav("nav.yourProfile")}</Link>
              </li>
              <Suspense>
                <EditorialLink label={tNav("nav.writeStory")} />
              </Suspense>
            </ul>
            <Suspense fallback={<SignInLink label={tNav("nav.signIn")} />}>
              <AccountLink signInLabel={tNav("nav.signIn")} />
            </Suspense>
          </div>
        </div>

        <div className="container masthead">
          <div className="masthead-meta">
            <Suspense>
              <EditionLeft />
            </Suspense>
          </div>
          <Link href="/" className="brand" aria-label="Good Morning Indian, home">
            <MastheadLogo />
            <span className="brand-tag">{tCommon("chrome.tagline")}</span>
          </Link>
          <div className="masthead-meta right">
            <Suspense>
              <EditionRight />
            </Suspense>
          </div>
        </div>
      </header>

      <nav className="nav" aria-label={tCommon("chrome.sections")}>
        <div className="container nav-inner">
          <Suspense fallback={<ul className="nav-links" />}>
            <Sections />
          </Suspense>
          <div className="nav-actions">
            <Suspense>
              <MobileNav />
            </Suspense>
            <form action="/search" className="search" role="search">
              <input type="search" name="q" placeholder={tSearch("search.placeholder")} aria-label={tSearch("search.placeholder")} />
              <button type="submit" aria-label={tCommon("common.search")}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                  <path d="m16.5 16.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </form>
            <ThemeToggle />
            <Suspense>
              <SubscribeLink label={tNav("nav.subscribe")} />
            </Suspense>
            <Suspense>
              <BellSlot />
            </Suspense>
            <Suspense>
              <NavAccount />
            </Suspense>
          </div>
        </div>
      </nav>

      <Suspense>
        <Ticker liveLabel={tNav("nav.live")} latestLabel={tNav("nav.latest")} />
      </Suspense>
      <Suspense>
        <Markets label={tNav("nav.markets")} delayedLabel={tCommon("chrome.delayed")} />
      </Suspense>
    </>
  );
}
