"use client";

import { useEffect, useRef, useState } from "react";

type AuthorPick = { slug: string; name: string };

export default function CoAuthorInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [options, setOptions] = useState<AuthorPick[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);
  const query = value.trim();

  useEffect(() => {
    if (query.length < 2) {
      requestRef.current += 1;
      return;
    }
    const request = ++requestRef.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/authors?q=${encodeURIComponent(query)}&per=5`, {
          credentials: "same-origin",
        });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as { authors?: AuthorPick[] };
        if (requestRef.current === request) setOptions(data.authors ?? []);
      } catch {
        if (requestRef.current === request) setOptions([]);
      } finally {
        if (requestRef.current === request) setLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div className="srch-authors" ref={rootRef}>
      <input
        type="text"
        value={value}
        maxLength={80}
        placeholder="Search or enter co-author name"
        aria-label="Co-author name"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          onChange(event.target.value);
          setOptions([]);
          setLoading(false);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      />
      {open && query.length >= 2 && (
        <div className="srch-authors-drop" role="listbox">
          {loading && <p className="srch-authors-note">Searching…</p>}
          {!loading && !options.length && <p className="srch-authors-note">No authors found.</p>}
          {!loading && options.map((author) => (
            <button
              key={author.slug}
              type="button"
              role="option"
              aria-selected="false"
              className="srch-authors-option"
              onClick={() => {
                onChange(author.name);
                setOpen(false);
                setOptions([]);
              }}
            >
              {author.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
