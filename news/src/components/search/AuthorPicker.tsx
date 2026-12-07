"use client";

// Author filter picker: searches the public author directory (/api/authors —
// editorial accounts only) and stores each pick as a hidden `author` input so
// the surrounding GET form submits it as a repeated URL param.
import { useEffect, useRef, useState } from "react";

export type AuthorPick = { slug: string; name: string };

export default function AuthorPicker({
  selected,
  onChange,
}: {
  selected: AuthorPick[];
  onChange: (next: AuthorPick[]) => void;
}) {
  const [text, setText] = useState("");
  const [options, setOptions] = useState<AuthorPick[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const reqRef = useRef(0);

  const query = text.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const id = ++reqRef.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/authors?q=${encodeURIComponent(query)}&per=5`, {
          credentials: "same-origin",
        });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { authors?: AuthorPick[] };
        if (reqRef.current !== id) return;
        const chosen = new Set(selected.map((a) => a.slug));
        setOptions((data.authors ?? []).filter((a) => !chosen.has(a.slug)).slice(0, 5));
      } catch {
        if (reqRef.current === id) setOptions([]);
      } finally {
        if (reqRef.current === id) setLoading(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, selected]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const pick = (author: AuthorPick) => {
    onChange([...selected, author]);
    setText("");
    setOptions([]);
  };

  return (
    <div className="srch-authors" ref={rootRef}>
      {selected.map((author) => (
        <span key={author.slug} className="srch-author-chip">
          <input type="hidden" name="author" value={author.slug} />
          {author.name}
          <button
            type="button"
            aria-label={`Remove ${author.name}`}
            onClick={() => onChange(selected.filter((a) => a.slug !== author.slug))}
          >
            ×
          </button>
        </span>
      ))}
      <input
        type="text"
        placeholder="Search authors…"
        aria-label="Search authors"
        autoComplete="off"
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
          // Short input pauses fetching — drop stale matches immediately.
          if (event.target.value.trim().length < 2) {
            setOptions([]);
            setLoading(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      />
      {open && query.length >= 2 && (
        <div className="srch-authors-drop" role="listbox">
          {loading && <p className="srch-authors-note">Searching…</p>}
          {!loading && !options.length && <p className="srch-authors-note">No authors found.</p>}
          {options.map((author) => (
            <button
              key={author.slug}
              type="button"
              role="option"
              aria-selected="false"
              className="srch-authors-option"
              onClick={() => pick(author)}
            >
              {author.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
