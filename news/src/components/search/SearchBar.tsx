"use client";

// Search page input and autocomplete. The idle panel shows recent searches,
// real trending tags and popular desks; after two characters it swaps to
// grouped public suggestions from /api/search/suggest.
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import AvatarImg from "@/components/AvatarImg";
import {
  addRecentSearch,
  clearRecentSearches,
  recentSearchesServerSnapshot,
  recentSearchesSnapshot,
  removeRecentSearch,
  subscribeRecentSearches,
} from "@/lib/recentSearches";
import { escapeRegExp, initials } from "@/lib/text";

type SuggestStory = {
  slug: string;
  title: string;
  sectionName: string;
  image: string;
  imageAlt?: string;
};

type SuggestPerson = {
  slug: string;
  name: string;
  role: string;
  photo?: string;
  avatarSeed?: string;
  avatarStyle?: import("@/lib/generateAvatarSvg").AvatarStyle;
  desk?: string;
};

type Suggestion = {
  stories: SuggestStory[];
  topics: string[];
  desks: { slug: string; name: string }[];
  journalists: SuggestPerson[];
  editors: SuggestPerson[];
};

type Option = {
  key: string;
  label: string;
  href?: string;
  query?: string;
  kind: "recent" | "topic" | "story" | "desk" | "journalist" | "editor" | "all";
};

const EMPTY: Suggestion = { stories: [], topics: [], desks: [], journalists: [], editors: [] };
const DEBOUNCE_MS = 300;
const CACHE_LIMIT = 30;

const titleCase = (value: string) =>
  value.replace(/\p{L}[\p{L}\p{N}'’-]*/gu, (word) => word[0].toUpperCase() + word.slice(1));

const uniqueTerms = (terms: string[]) => {
  const seen = new Set<string>();
  return terms.filter((term) => {
    const key = term.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

function HighlightedText({ text, query }: { text: string; query: string }) {
  const terms = [...new Set([query, ...query.split(/\s+/)])].filter(
    (term) => term.trim().length >= 2,
  );
  if (!terms.length) return text;
  const rx = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "ig");
  return text.split(rx).map((part, index) =>
    index % 2 ? <mark key={`${part}-${index}`}>{part}</mark> : part,
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m16.5 16.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <path d="M4 5v5h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.5 10A8 8 0 1 1 4 15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 8v4l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function ArrowUpRight() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DeskIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <path d="M5 5h14v14H5z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 9h8M8 13h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function ChevronRight() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function SearchBar({
  initialQ,
  tab,
  trending,
  desks,
  autoFocus = false,
  idPrefix = "srch",
}: {
  initialQ: string;
  tab: string;
  trending: string[];
  desks: { slug: string; name: string }[];
  autoFocus?: boolean;
  idPrefix?: string;
}) {
  const router = useRouter();
  const elementId = useCallback((name: string) => `${idPrefix}-${name}`, [idPrefix]);
  const [value, setValue] = useState(initialQ);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [data, setData] = useState<Suggestion>(EMPTY);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const recent = useSyncExternalStore(
    subscribeRecentSearches,
    recentSearchesSnapshot,
    recentSearchesServerSnapshot,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqRef = useRef(0);
  const cacheRef = useRef(new Map<string, Suggestion>());

  const query = value.trim();
  const idle = query.length < 2;
  const visibleRecent = recent.slice(0, 4);
  const visibleTrending = uniqueTerms(trending).slice(0, 8);
  const visibleDesks = desks.slice(0, 6);

  const go = useCallback(
    (term: string, type?: string) => {
      const q = term.trim();
      if (!q) return;
      addRecentSearch(q);
      setValue(q);
      setOpen(false);
      setActiveKey(null);
      const target = type && type !== "all" ? `&type=${encodeURIComponent(type)}` : "";
      router.push(`/search?q=${encodeURIComponent(q)}${target}`);
    },
    [router],
  );

  const submit = useCallback(() => go(query, tab), [go, query, tab]);

  // Debounce suggestions, cancel superseded requests, ignore stale responses,
  // and reuse exact-query results instead of asking the API twice.
  useEffect(() => {
    const id = ++reqRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        setFailed(false);
        abortRef.current?.abort();
        if (idle) {
          setData(EMPTY);
          setLoading(false);
          return;
        }

        const cached = cacheRef.current.get(query);
        if (cached) {
          setData(cached);
          setLoading(false);
          return;
        }

        abortRef.current = controller;
        setData(EMPTY);
        setLoading(true);
        try {
          const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(query)}`, {
            signal: controller.signal,
            credentials: "same-origin",
          });
          if (!res.ok) throw new Error(`Suggestions failed: ${res.status}`);
          const next = (await res.json()) as Suggestion;
          if (reqRef.current !== id) return;
          cacheRef.current.delete(query);
          cacheRef.current.set(query, next);
          if (cacheRef.current.size > CACHE_LIMIT) {
            cacheRef.current.delete(cacheRef.current.keys().next().value!);
          }
          setData(next);
          setFailed(false);
        } catch {
          if (reqRef.current === id && !controller.signal.aborted) {
            setData(EMPTY);
            setFailed(true);
          }
        } finally {
          if (reqRef.current === id) setLoading(false);
          if (abortRef.current === controller) abortRef.current = null;
        }
      },
      idle || cacheRef.current.has(query) ? 0 : DEBOUNCE_MS,
    );

    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
      controller.abort();
    };
  }, [query, idle]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const options = useMemo<Option[]>(() => {
    if (idle) {
      return [
        ...visibleRecent.map((term) => ({
          key: `r:${term}`,
          label: term,
          query: term,
          kind: "recent" as const,
        })),
        ...visibleTrending.map((term) => ({
          key: `t:${term}`,
          label: titleCase(term),
          query: term,
          kind: "topic" as const,
        })),
        ...visibleDesks.map((desk) => ({
          key: `d:${desk.slug}`,
          label: desk.name,
          href: `/${desk.slug}`,
          kind: "desk" as const,
        })),
      ];
    }

    const out: Option[] = [
      ...data.stories.map((story) => ({
        key: `s:${story.slug}`,
        label: story.title,
        href: `/article/${story.slug}`,
        kind: "story" as const,
      })),
      ...data.topics.map((topic) => ({
        key: `t:${topic}`,
        label: titleCase(topic),
        query: topic,
        kind: "topic" as const,
      })),
      ...data.desks.map((desk) => ({
        key: `d:${desk.slug}`,
        label: desk.name,
        href: `/${desk.slug}`,
        kind: "desk" as const,
      })),
      ...data.journalists.map((person) => ({
        key: `j:${person.slug}`,
        label: person.name,
        href: `/author/${person.slug}`,
        kind: "journalist" as const,
      })),
      ...data.editors.map((person) => ({
        key: `e:${person.slug}`,
        label: person.name,
        href: `/author/${person.slug}`,
        kind: "editor" as const,
      })),
    ];
    out.push({
      key: "all",
      label: `View all results for “${query}”`,
      href: `/search?q=${encodeURIComponent(query)}`,
      query,
      kind: "all",
    });
    return out;
  }, [data, idle, query, visibleDesks, visibleRecent, visibleTrending]);

  const optionIndexByKey = useMemo(
    () => new Map(options.map((option, index) => [option.key, index])),
    [options],
  );
  const activeIndex = activeKey === null ? -1 : (optionIndexByKey.get(activeKey) ?? -1);

  useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(elementId(`opt-${activeIndex}`))?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, elementId]);

  const choose = (option: Option) => {
    if (option.query) {
      go(option.query, tab);
      return;
    }
    setOpen(false);
    setActiveKey(null);
    if (option.href) router.push(option.href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      if (!options.length) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const next = options[(activeIndex + delta + options.length) % options.length];
      setActiveKey(next.key);
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && options[activeIndex]) {
        event.preventDefault();
        choose(options[activeIndex]);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      setActiveKey(null);
    }
  };

  const hasLiveResults =
    data.stories.length +
      data.topics.length +
      data.desks.length +
      data.journalists.length +
      data.editors.length >
    0;
  const showDrop = open && (idle ? options.length > 0 : true);
  const statusMessage = idle
    ? `${options.length} search suggestions available.`
    : loading
      ? "Searching suggestions."
      : failed
        ? "Suggestions are unavailable."
        : hasLiveResults
          ? `${options.length - 1} suggestions found.`
          : `No suggestions found for ${query}.`;

  const optionProps = (key: string, className: string) => {
    const index = optionIndexByKey.get(key) ?? -1;
    return {
      id: elementId(`opt-${index}`),
      role: "option" as const,
      "aria-selected": activeIndex === index,
      className: `${className}${activeIndex === index ? " active" : ""}`,
      tabIndex: -1,
      onMouseEnter: () => setActiveKey(key),
    };
  };

  const renderPerson = (person: SuggestPerson, key: string) => {
    const option = options[optionIndexByKey.get(key) ?? -1];
    return (
      <button
        key={key}
        type="button"
        {...optionProps(key, "srch-option srch-person-option")}
        aria-label={`${person.name}, ${person.role}${person.desk ? `, ${person.desk}` : ""}`}
        onClick={() => option && choose(option)}
      >
        {person.avatarSeed ? (
          <AvatarImg
            src={person.photo}
            name={person.name}
            avatarSeed={person.avatarSeed}
            avatarStyle={person.avatarStyle}
            className="srch-avatar"
            alt=""
          />
        ) : person.photo ? (
          <AvatarImg src={person.photo} className="srch-avatar" alt="" />
        ) : (
          <span className="srch-avatar srch-avatar-fallback">{initials(person.name)}</span>
        )}
        <span className="srch-option-text">
          <span className="srch-option-title">{person.name}</span>
          <span className="srch-option-meta">
            {person.role}
            {person.desk ? ` · ${person.desk}` : ""}
          </span>
        </span>
        <ChevronRight />
      </button>
    );
  };

  const renderDesk = (desk: { slug: string; name: string }, compact = false) => {
    const key = `d:${desk.slug}`;
    const option = options[optionIndexByKey.get(key) ?? -1];
    return (
      <button
        key={key}
        type="button"
        {...optionProps(key, compact ? "srch-option srch-desk-card" : "srch-option")}
        onClick={() => option && choose(option)}
      >
        <DeskIcon />
        <span className="srch-option-title">{desk.name}</span>
        <span className="srch-option-action">{compact ? "Open desk" : "View desk"}</span>
        <ChevronRight />
      </button>
    );
  };

  return (
    <form
      className="srch-form"
      role="search"
      action="/search"
      method="get"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {tab !== "all" && <input type="hidden" name="type" value={tab} />}
      <div className="srch-box" ref={rootRef}>
        <svg className="srch-box-icon" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m16.5 16.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          name="q"
          role="combobox"
          aria-expanded={showDrop}
          aria-controls={elementId("drop")}
          aria-haspopup="listbox"
          aria-activedescendant={showDrop && activeIndex >= 0 ? elementId(`opt-${activeIndex}`) : undefined}
          aria-autocomplete="list"
          aria-describedby={elementId("drop-status")}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck="false"
          placeholder="Search headlines, topics, desks, journalists…"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            setData(EMPTY);
            setFailed(false);
            setLoading(next.trim().length >= 2 && !cacheRef.current.has(next.trim()));
            setOpen(true);
            setActiveKey(null);
          }}
          onKeyDown={onKeyDown}
        />
        {value && (
          <button
            type="button"
            className="srch-clear"
            aria-label="Clear search"
            onClick={() => {
              setValue("");
              setData(EMPTY);
              setFailed(false);
              setActiveKey(null);
              inputRef.current?.focus();
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
        <button type="submit" className="srch-submit">
          Search
        </button>

        {showDrop && (
          <div
            className="srch-drop"
            role="listbox"
            id={elementId("drop")}
            aria-label={idle ? "Search suggestions" : `Suggestions for ${query}`}
          >
            <span className="sr-only" id={elementId("drop-status")} aria-live="polite">
              {statusMessage}
            </span>
            {idle ? (
              <>
                {visibleRecent.length > 0 && (
                  <div className="srch-drop-group" role="group" aria-labelledby={elementId("recent-label")}>
                    <div className="srch-drop-head" id={elementId("recent-head")}>
                      <span id={elementId("recent-label")}>Recent searches</span>
                      <button type="button" className="srch-drop-clear" onClick={clearRecentSearches}>
                        Clear all
                      </button>
                    </div>
                    {visibleRecent.map((term) => {
                      const key = `r:${term}`;
                      const option = options[optionIndexByKey.get(key) ?? -1];
                      return (
                        <div key={key} className="srch-recent-row">
                          <button
                            type="button"
                            {...optionProps(key, "srch-option srch-recent-option")}
                            onClick={() => option && choose(option)}
                          >
                            <HistoryIcon />
                            <span className="srch-option-title">{term}</span>
                          </button>
                          <button
                            type="button"
                            className="srch-recent-x"
                            aria-label={`Remove “${term}” from recent searches`}
                            onClick={() => removeRecentSearch(term)}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="srch-drop-discovery">
                  {visibleTrending.length > 0 && (
                    <div className="srch-drop-group" role="group" aria-labelledby={elementId("trending-head")}>
                      <div className="srch-drop-head" id={elementId("trending-head")}>Trending topics</div>
                      <div className="srch-topic-grid">
                        {visibleTrending.map((term) => {
                          const key = `t:${term}`;
                          const option = options[optionIndexByKey.get(key) ?? -1];
                          return (
                            <button
                              key={key}
                              type="button"
                              {...optionProps(key, "srch-topic-chip")}
                              onClick={() => option && choose(option)}
                            >
                              <span>{titleCase(term)}</span>
                              <ArrowUpRight />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {visibleDesks.length > 0 && (
                    <div className="srch-drop-group" role="group" aria-labelledby={elementId("desks-head")}>
                      <div className="srch-drop-head" id={elementId("desks-head")}>Popular desks</div>
                      <div className="srch-desk-grid">
                        {visibleDesks.map((desk) => renderDesk(desk, true))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {loading && (
                  <div className="srch-drop-skeleton" role="status" aria-label="Loading suggestions">
                    {[0, 1, 2].map((row) => (
                      <div key={row} className="srch-skel-row">
                        <span className="srch-skel-thumb" />
                        <span className="srch-skel-lines">
                          <span className="srch-skel-line" />
                          <span className="srch-skel-line short" />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {!loading && failed && (
                  <div className="srch-drop-status">Suggestions are unavailable — press Enter to search.</div>
                )}
                {!loading && !failed && !hasLiveResults && (
                  <div className="srch-drop-status">No matches found — press Enter to search.</div>
                )}

                {data.stories.length > 0 && (
                  <div className="srch-drop-group" role="group" aria-labelledby={elementId("stories-head")}>
                    <div className="srch-drop-head" id={elementId("stories-head")}>Stories</div>
                    {data.stories.map((story) => {
                      const key = `s:${story.slug}`;
                      const option = options[optionIndexByKey.get(key) ?? -1];
                      return (
                        <button
                          key={key}
                          type="button"
                          {...optionProps(key, "srch-option srch-story-option")}
                          onClick={() => option && choose(option)}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={story.image} alt="" loading="eager" className="srch-story-thumb" />
                          <span className="srch-option-text">
                            <span className="srch-option-title">
                              <HighlightedText text={story.title} query={query} />
                            </span>
                            <span className="srch-option-meta">{story.sectionName}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {data.topics.length > 0 && (
                  <div className="srch-drop-group" role="group" aria-labelledby={elementId("topics-head")}>
                    <div className="srch-drop-head" id={elementId("topics-head")}>Topics</div>
                    {data.topics.map((topic) => {
                      const key = `t:${topic}`;
                      const option = options[optionIndexByKey.get(key) ?? -1];
                      return (
                        <button
                          key={key}
                          type="button"
                          {...optionProps(key, "srch-option")}
                          onClick={() => option && choose(option)}
                        >
                          <SearchIcon />
                          <span className="srch-option-title">{titleCase(topic)}</span>
                          <ChevronRight />
                        </button>
                      );
                    })}
                  </div>
                )}

                {data.desks.length > 0 && (
                  <div className="srch-drop-group" role="group" aria-labelledby={elementId("live-desks-head")}>
                    <div className="srch-drop-head" id={elementId("live-desks-head")}>News desks</div>
                    {data.desks.map((desk) => renderDesk(desk))}
                  </div>
                )}

                {data.journalists.length > 0 && (
                  <div className="srch-drop-group" role="group" aria-labelledby={elementId("journalists-head")}>
                    <div className="srch-drop-head" id={elementId("journalists-head")}>Journalists</div>
                    {data.journalists.map((person) => renderPerson(person, `j:${person.slug}`))}
                  </div>
                )}

                {data.editors.length > 0 && (
                  <div className="srch-drop-group" role="group" aria-labelledby={elementId("editors-head")}>
                    <div className="srch-drop-head" id={elementId("editors-head")}>Editors</div>
                    {data.editors.map((person) => renderPerson(person, `e:${person.slug}`))}
                  </div>
                )}

                {(() => {
                  const option = options[optionIndexByKey.get("all") ?? -1];
                  return (
                    <button
                      type="button"
                      {...optionProps("all", "srch-option srch-drop-all")}
                      onClick={() => option && choose(option)}
                    >
                      View all results for “{query}”
                      <ChevronRight />
                    </button>
                  );
                })()}
              </>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
