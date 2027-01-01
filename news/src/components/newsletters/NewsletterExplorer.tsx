"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { setNewsletter } from "@/app/actions";
import GlobalSendTime from "@/components/GlobalSendTime";
import type { Newsletter } from "@/lib/newsletters";
import { GLOBAL_SEND_TIME } from "@/lib/scheduler";
import styles from "./NewsletterExplorer.module.css";
import DeskRow from "./DeskRow";
import LetterCompact from "./LetterCompact";
import LetterFeatured from "./LetterFeatured";
import { GearIcon, SearchIcon } from "./icons";

type Tab = "all" | "subscribed" | "daily" | "weekly" | "premium_plus";

// Compact delivery-preferences row in the header — the saved time at a
// glance, with a settings toggle opening the existing GlobalSendTime editor.
function DeliveryPrefs({
  sendTime,
  signedIn,
}: {
  sendTime: string | null;
  signedIn: boolean;
}) {
  const [open, setOpen] = useState(false);
  const effective = sendTime || GLOBAL_SEND_TIME;
  return (
    <div className="nl-prefs">
      <span className="nl-prefs-summary">
        Delivered at <strong>{effective}</strong> on each newsletter&apos;s scheduled day
      </span>
      {signedIn && (
        <button
          type="button"
          className="nl-prefs-gear"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label="Manage delivery preferences"
        >
          <GearIcon />
          Delivery settings
        </button>
      )}
      {open && signedIn && (
        <div className="nl-prefs-panel">
          <GlobalSendTime initialTime={sendTime} signedIn={signedIn} />
        </div>
      )}
    </div>
  );
}

export default function NewsletterExplorer({
  flagships,
  desks,
  subscribedIds,
  formats,
  supportedFormats,
  recommendedFormats,
  sendTime,
  signedIn,
  premium,
  premiumPlus,
  briefingFreeCount,
  loadWarning,
}: {
  flagships: Newsletter[];
  desks: Newsletter[];
  subscribedIds: string[];
  formats: Record<string, string>;
  supportedFormats: Record<string, string[]>;
  recommendedFormats: Record<string, string>;
  sendTime: string | null;
  signedIn: boolean;
  premium: boolean;
  premiumPlus: boolean;
  briefingFreeCount?: number;
  loadWarning?: string;
}) {
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [subs, setSubs] = useState<Set<string>>(new Set(subscribedIds));
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState("");
  const [bulkError, setBulkError] = useState("");

  const shared = useMemo(
    () => ({ signedIn, premium, premiumPlus, sendTime }),
    [signedIn, premium, premiumPlus, sendTime],
  );
  const markSubscribed = (letterId: string, on: boolean) =>
    setSubs((current) => {
      const next = new Set(current);
      if (on) next.add(letterId);
      else next.delete(letterId);
      return next;
    });

  const propsFor = (letter: Newsletter) => ({
    letter,
    subscribed: subs.has(letter.id),
    ...shared,
    initialFormat: formats[letter.id],
    supportedFormats: supportedFormats[letter.id],
    recommendedFormat: recommendedFormats[letter.id],
    onChange: (on: boolean) => markSubscribed(letter.id, on),
  });

  const isDaily = (letter: Newsletter) =>
    /(daily|weekdays|trading days)/i.test(letter.cadence);
  const matchesTab = (letter: Newsletter) => {
    switch (tab) {
      case "subscribed":
        return subs.has(letter.id);
      case "daily":
        return isDaily(letter);
      case "weekly":
        return !isDaily(letter);
      case "premium_plus":
        return letter.tier === "premium_plus";
      default:
        return true;
    }
  };
  const visibleFlagships = flagships.filter(matchesTab);
  const featured = visibleFlagships.find((letter) => letter.featured);
  const compactFlagships = visibleFlagships.filter((letter) => letter !== featured);
  const needle = query.trim().toLowerCase();
  const visibleDesks = desks.filter((letter) => {
    if (!matchesTab(letter)) return false;
    return (
      !needle ||
      letter.name.toLowerCase().includes(needle) ||
      letter.topics.some((topic) => topic.toLowerCase().includes(needle)) ||
      letter.blurb.toLowerCase().includes(needle)
    );
  });

  const allCount = flagships.length + desks.length;
  const plusCount = [...flagships, ...desks].filter(
    (letter) => letter.tier === "premium_plus",
  ).length;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "all", label: "All", count: allCount },
    { id: "subscribed", label: "Subscribed", count: subs.size },
    { id: "daily", label: "Daily" },
    { id: "weekly", label: "Weekly" },
    { id: "premium_plus", label: "✦ Premium Plus", count: plusCount },
  ];

  const tierAvailable = (letter: Newsletter) =>
    letter.tier === "free" ||
    (letter.tier === "premium" && premium) ||
    (letter.tier === "premium_plus" && premiumPlus);
  const bulkCandidates = desks.filter(
    (letter) => !subs.has(letter.id) && tierAvailable(letter),
  );
  const bulkNeedsUpgrade = desks.some(
    (letter) => !subs.has(letter.id) && !tierAvailable(letter),
  );

  const subscribeToAll = async () => {
    setBulkBusy(true);
    setBulkMessage("");
    setBulkError("");
    try {
      const results = await Promise.all(
        bulkCandidates.map(async (letter) => ({
          letter,
          result: await setNewsletter(letter.id, true),
        })),
      );
      const added = results.filter((item) => !("error" in item.result));
      const failed = results.filter((item) => "error" in item.result);
      if (added.length) {
        setSubs((current) => {
          const next = new Set(current);
          for (const item of added) next.add(item.letter.id);
          return next;
        });
      }
      if (failed.length) {
        const firstFailure = failed[0].result;
        setBulkError(
          `${added.length} subscribed; ${failed.length} could not be added. ${
            "error" in firstFailure ? firstFailure.error : "Please try again."
          }`,
        );
      } else if (added.length) {
        const upgradeHint = bulkNeedsUpgrade
          ? " Upgrade to Premium or Premium Plus for the remaining editions."
          : "";
        setBulkMessage(
          `Subscribed to ${added.length} desk edition${added.length === 1 ? "" : "s"}.${upgradeHint}`,
        );
      } else {
        setBulkMessage("All available desk editions are already subscribed.");
      }
    } catch (error) {
      setBulkError(
        error instanceof Error ? error.message : "Could not subscribe to desk editions.",
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkButton = !signedIn ? (
    <Link className="nl-btn outline nl-bulk-subscribe" href="/signin?next=%2Fnewsletters">
      + Subscribe to all
    </Link>
  ) : bulkCandidates.length ? (
    <button
      type="button"
      className="nl-btn outline nl-bulk-subscribe"
      disabled={bulkBusy}
      onClick={() => void subscribeToAll()}
    >
      {bulkBusy ? "Subscribing…" : "+ Subscribe to all"}
    </button>
  ) : bulkNeedsUpgrade ? (
    <Link className="nl-btn outline nl-bulk-subscribe" href="/subscribe">
      + Subscribe to all
    </Link>
  ) : (
    <button type="button" className="nl-btn outline nl-bulk-subscribe" disabled>
      + Subscribe to all
    </button>
  );

  const deskSection = (list: Newsletter[]) => (
    <section className="nl-section">
      <div className="nl-section-head">
        <h2>Desk editions</h2>
        <div className="nl-section-tools">
          <div className="nl-tier-legend" aria-label="Newsletter tiers">
            <span>• Included with Premium</span>
            <span className="nl-tier-legend-plus">✦ Premium Plus Exclusive</span>
          </div>
          <label className="nl-search">
            <SearchIcon />
            <input
              type="search"
              value={query}
              placeholder="Search desks..."
              aria-label="Search desk newsletters"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {bulkButton}
        </div>
      </div>
      {list.length ? (
        <div className="nl-desk-list">
          {list.map((letter) => (
            <DeskRow key={letter.id} {...propsFor(letter)} />
          ))}
        </div>
      ) : (
        <p className="nl-empty">
          {needle
            ? `No desk editions match “${query}”.`
            : tab === "subscribed"
              ? "You haven't subscribed to any desk editions in this view."
              : "No desk editions match this filter."}
        </p>
      )}
      {bulkMessage && <p className="nl-bulk-message" role="status">{bulkMessage}</p>}
      {bulkError && <p className="nl-bulk-error" role="alert">{bulkError}</p>}
    </section>
  );

  return (
    <div className={styles.explorer}>
      <header className="nl-head">
        <h1 className="nl-title">Newsletters</h1>
        <p className="nl-lede">
          Daily and weekly editions from our desks, straight to your inbox.
        </p>
        <DeliveryPrefs sendTime={sendTime} signedIn={signedIn} />
        {loadWarning && <p className="form-note nl-load-warning" role="status">{loadWarning}</p>}
      </header>

      <nav className="nl-tabs" aria-label="Newsletter views">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nl-tab${tab === item.id ? " active" : ""}${item.id === "premium_plus" ? " nl-tab-premium-plus" : ""}`}
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
            {item.count !== undefined && <span className="nl-tab-count">{item.count}</span>}
          </button>
        ))}
      </nav>

      {tab === "subscribed" && subs.size === 0 ? (
          <div className="nl-empty nl-empty-block">
            <p>
              You haven&apos;t subscribed to any newsletters yet.
              {signedIn ? " Pick one from All." : " Sign in to manage your picks."}
            </p>
            <button type="button" className="nl-btn" onClick={() => setTab("all")}>
              Browse newsletters
            </button>
          </div>
        ) : (
          <>
            {featured && (
              <LetterFeatured
                {...propsFor(featured)}
                briefingFreeCount={featured.id === "briefing" ? briefingFreeCount : undefined}
              />
            )}
            {compactFlagships.length > 0 && (
              <section className="nl-section">
                <div className="nl-section-head">
                  <h2>Flagship editions</h2>
                </div>
                <div className="nl-compact-grid">
                  {compactFlagships.map((letter) => (
                    <LetterCompact key={letter.id} {...propsFor(letter)} />
                  ))}
                </div>
              </section>
            )}
            {deskSection(visibleDesks)}
          </>
        )}
    </div>
  );
}
