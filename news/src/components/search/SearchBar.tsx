"use client";

// The search page's main input: crimson submit, clear button, and an
// autocomplete dropdown fed by /api/search/suggest on a 350ms debounce.
// While focused with an empty/short query it shows recent searches
// (localStorage) plus trending topics and popular desks passed from the
// server. Stale responses are dropped by an AbortController + request id.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  addRecentSearch,
  clearRecentSearches,
  recentSearchesServerSnapshot,
  recentSearchesSnapshot,
  removeRecentSearch,
  subscribeRecentSearches,
} from "@/lib/recentSearches";

type Suggestion = {
  terms: string[];
  articles: { slug: string; title: string; sectionName: string }[];
  desks: { slug: string; name: string }[];
  people: { slug: string; name: string; role: string; photo?: string }[];
};

type Option = { key: string; label: string; href: string; kind: "term" | "article" | "desk" | "person" | "all" };

const EMPTY: Suggestion = { terms: [], articles: [], desks: [], people: [] };

export default function SearchBar({
  initialQ,
  tab,
  trending,
  desks,
}: {
  initialQ: string;
  tab: string;
  trending: string[];
  desks: { slug: string; name: string }[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(initialQ);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<Suggestion>(EMPTY);
  // Keyboard highlight tracks the option's key — if a refetched list drops
  // it, the derived index below falls back to "nothing highlighted".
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

  const query = value.trim();
  const idle = query.length < 2;

  const go = useCallback(
    (term: string, type?: string) => {
      const q = term.trim();
      if (!q) return;
      addRecentSearch(q);
      setOpen(false);
      const target = type && type !== "all" ? `&type=${encodeURIComponent(type)}` : "";
      router.push(`/search?q=${encodeURIComponent(q)}${target}`);
    },
    [router],
  );

  const submit = useCallback(() => go(query, tab), [go, query, tab]);

  // Debounced suggest fetch. Aborts the previous request and ignores a
  // response that isn't the latest one. Stale results from an earlier query
  // are dropped in the input's onChange when it falls below two characters.
  useEffect(() => {
    if (idle) return;
    const id = ++reqRef.current;
    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
          credentials: "same-origin",
        });
        if (!res.ok) throw new Error();
        const next = (await res.json()) as Suggestion;
        if (reqRef.current === id) setData(next);
      } catch {
        if (reqRef.current === id && !controller.signal.aborted) setData(EMPTY);
      } finally {
        if (reqRef.current === id) setLoading(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, idle]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Flat option list in render order — keyboard navigation indexes into it.
  const options = useMemo<Option[]>(() => {
    if (idle) return [];
    const out: Option[] = [
      ...data.terms.map((term) => ({
        key: `t:${term}`,
        label: term,
        href: `/search?q=${encodeURIComponent(term)}`,
        kind: "term" as const,
      })),
      ...data.articles.map((article) => ({
        key: `a:${article.slug}`,
        label: article.title,
        href: `/article/${article.slug}`,
        kind: "article" as const,
      })),
      ...data.desks.map((desk) => ({
        key: `d:${desk.slug}`,
        label: desk.name,
        href: `/${desk.slug}`,
        kind: "desk" as const,
      })),
      ...data.people.map((person) => ({
        key: `p:${person.slug}`,
        label: person.name,
        href: `/author/${person.slug}`,
        kind: "person" as const,
      })),
    ];
    if (query.length >= 2) {
      out.push({
        key: "all",
        label: `View all results for “${query}”`,
        href: `/search?q=${encodeURIComponent(query)}`,
        kind: "all",
      });
    }
    return out;
  }, [data, idle, query]);

  // Option key → position in the flat list, for keyboard nav + ARIA ids.
  const optionIndexByKey = useMemo(
    () => new Map(options.map((option, index) => [option.key, index])),
    [options],
  );
  const activeIndex = activeKey === null ? -1 : (optionIndexByKey.get(activeKey) ?? -1);

  const choose = (option: Option) => {
    if (option.kind === "term" || option.kind === "all") {
      go(option.kind === "all" ? query : option.label, tab);
      return;
    }
    setOpen(false);
    router.push(option.href);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!open) {
        setOpen(true);
        return;
      }
      if (!options.length) return;
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const next = options[(activeIndex + delta + options.length) % options.length];
      setActiveKey(next.key);
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && options[activeIndex]) {
        event.preventDefault();
        choose(options[activeIndex]);
      }
      // Otherwise the form submits normally.
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  const hasResults =
    data.terms.length + data.articles.length + data.desks.length + data.people.length > 0;
  const showDrop = open && (idle ? recent.length + trending.length + desks.length > 0 : true);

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
          aria-controls="srch-drop"
          aria-activedescendant={activeIndex >= 0 ? `srch-opt-${activeIndex}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck="false"
          placeholder="Search headlines, topics, desks, journalists…"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
            // Below the suggest threshold the idle panel shows — drop stale
            // matches so they can't flash back on the next keystroke.
            if (event.target.value.trim().length < 2) {
              setData(EMPTY);
              setLoading(false);
            }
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
          <div className="srch-drop" role="listbox" id="srch-drop">
            {idle ? (
              <>
                {recent.length > 0 && (
                  <div className="srch-drop-group">
                    <div className="srch-drop-head">
                      <span>Recent searches</span>
                      <button
                        type="button"
                        className="srch-drop-clear"
                        onClick={clearRecentSearches}
                      >
                        Clear
                      </button>
                    </div>
                    {recent.map((term) => (
                      <div key={term} className="srch-drop-item srch-recent">
                        <button
                          type="button"
                          className="srch-drop-main"
                          onClick={() => go(term, tab)}
                        >
                          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
                            <path d="M12 7v5l3 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                          </svg>
                          {term}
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
                    ))}
                  </div>
                )}
                <div className="srch-drop-discovery">
                  {trending.length > 0 && (
                    <div className="srch-drop-group">
                      <div className="srch-drop-head">Trending topics</div>
                      {trending.map((term) => (
                        <button
                          key={term}
                          type="button"
                          className="srch-drop-item srch-drop-main"
                          onClick={() => go(term, tab)}
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  )}
                  {desks.length > 0 && (
                    <div className="srch-drop-group">
                      <div className="srch-drop-head">Popular desks</div>
                      {desks.map((desk) => (
                        <a key={desk.slug} className="srch-drop-item" href={`/${desk.slug}`}>
                          {desk.name}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {loading && <div className="srch-drop-status">Searching…</div>}
                {!loading && !hasResults && (
                  <div className="srch-drop-status">No suggestions — press Enter to search.</div>
                )}
                {data.terms.length > 0 && (
                  <div className="srch-drop-group">
                    <div className="srch-drop-head">Suggestions</div>
                    {data.terms.map((term) => {
                      const index = optionIndexByKey.get(`t:${term}`) ?? -1;
                      return (
                        <button
                          key={term}
                          type="button"
                          id={`srch-opt-${index}`}
                          role="option"
                          aria-selected={activeIndex === index}
                          className={`srch-drop-item${activeIndex === index ? " active" : ""}`}
                          onMouseEnter={() => setActiveKey(`t:${term}`)}
                          onClick={() => go(term, tab)}
                        >
                          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                            <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                            <path d="m16.5 16.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                          </svg>
                          {term}
                        </button>
                      );
                    })}
                  </div>
                )}
                {data.articles.length > 0 && (
                  <div className="srch-drop-group">
                    <div className="srch-drop-head">Articles</div>
                    {data.articles.map((article) => {
                      const index = optionIndexByKey.get(`a:${article.slug}`) ?? -1;
                      return (
                        <a
                          key={article.slug}
                          id={`srch-opt-${index}`}
                          role="option"
                          aria-selected={activeIndex === index}
                          className={`srch-drop-item${activeIndex === index ? " active" : ""}`}
                          href={`/article/${article.slug}`}
                          onMouseEnter={() => setActiveKey(`a:${article.slug}`)}
                        >
                          <span className="srch-drop-title">{article.title}</span>
                          <span className="srch-drop-sub">{article.sectionName}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
                {data.desks.length > 0 && (
                  <div className="srch-drop-group">
                    <div className="srch-drop-head">Desks</div>
                    {data.desks.map((desk) => {
                      const index = optionIndexByKey.get(`d:${desk.slug}`) ?? -1;
                      return (
                        <a
                          key={desk.slug}
                          id={`srch-opt-${index}`}
                          role="option"
                          aria-selected={activeIndex === index}
                          className={`srch-drop-item${activeIndex === index ? " active" : ""}`}
                          href={`/${desk.slug}`}
                          onMouseEnter={() => setActiveKey(`d:${desk.slug}`)}
                        >
                          {desk.name}
                        </a>
                      );
                    })}
                  </div>
                )}
                {data.people.length > 0 && (
                  <div className="srch-drop-group">
                    <div className="srch-drop-head">Journalists &amp; editors</div>
                    {data.people.map((person) => {
                      const index = optionIndexByKey.get(`p:${person.slug}`) ?? -1;
                      return (
                        <a
                          key={person.slug}
                          id={`srch-opt-${index}`}
                          role="option"
                          aria-selected={activeIndex === index}
                          className={`srch-drop-item${activeIndex === index ? " active" : ""}`}
                          href={`/author/${person.slug}`}
                          onMouseEnter={() => setActiveKey(`p:${person.slug}`)}
                        >
                          <span className="srch-drop-title">{person.name}</span>
                          <span className="srch-drop-sub">{person.role}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
                {query.length >= 2 &&
                  (() => {
                    const index = optionIndexByKey.get("all") ?? -1;
                    return (
                      <button
                        type="button"
                        id={`srch-opt-${index}`}
                        role="option"
                        aria-selected={activeIndex === index}
                        className={`srch-drop-item srch-drop-all${activeIndex === index ? " active" : ""}`}
                        onMouseEnter={() => setActiveKey("all")}
                        onClick={submit}
                      >
                        View all results for “{query}” →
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
