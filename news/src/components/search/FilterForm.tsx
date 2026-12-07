"use client";

// The filter sidebar form — also rendered inside the mobile filter sheet.
// A plain GET form at heart (works without JS); the enhanced submit rebuilds
// the URL cleanly, skipping empty values and resetting pagination.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import AuthorPicker, { type AuthorPick } from "./AuthorPicker";

export type FilterFormProps = {
  id: string;
  state: {
    q: string;
    tab: string;
    sort: string;
    desks: string[];
    kinds: string[];
    authors: string[];
    date: string;
    from?: string;
    to?: string;
  };
  desks: { slug: string; name: string }[];
  kinds: { id: string; label: string }[];
  authors: AuthorPick[]; // resolved names for the selected author slugs
  variant: "articles" | "people" | "none";
  // Desks shown before the "Show all desks" toggle.
  visibleDesks?: number;
};

const DATE_OPTIONS = [
  { id: "any", label: "Any time" },
  { id: "day", label: "Past 24 hours" },
  { id: "week", label: "Past week" },
  { id: "month", label: "Past month" },
  { id: "year", label: "Past year" },
  { id: "custom", label: "Custom range" },
];

export default function FilterForm({
  id,
  state,
  desks,
  kinds,
  authors,
  variant,
  visibleDesks = 6,
}: FilterFormProps) {
  const router = useRouter();
  const [selectedAuthors, setSelectedAuthors] = useState<AuthorPick[]>(authors);
  const [date, setDate] = useState(state.date);
  const formRef = useRef<HTMLFormElement>(null);
  // Auto-open "Show all desks" when a selected desk is beyond the first cut.
  const overflowSelected = state.desks.some(
    (slug) => !desks.slice(0, visibleDesks).some((desk) => desk.slug === slug),
  );

  if (variant === "none") return null;

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    if (state.q) params.set("q", state.q);
    if (state.tab !== "all") params.set("type", state.tab);
    if (state.sort !== "relevance") params.set("sort", state.sort);
    for (const desk of data.getAll("desk")) params.append("desk", String(desk));
    for (const kind of data.getAll("kind")) params.append("kind", String(kind));
    for (const author of selectedAuthors) params.append("author", author.slug);
    const nextDate = String(data.get("date") ?? "any");
    if (nextDate !== "any") params.set("date", nextDate);
    if (nextDate === "custom") {
      const from = String(data.get("from") ?? "");
      const to = String(data.get("to") ?? "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(from)) params.set("from", from);
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) params.set("to", to);
    }
    router.push(`/search?${params.toString()}`);
  };

  return (
    <form
      id={id}
      ref={formRef}
      className="srch-filter-form"
      action="/search"
      method="get"
      onSubmit={onSubmit}
    >
      <input type="hidden" name="q" value={state.q} />
      {state.tab !== "all" && <input type="hidden" name="type" value={state.tab} />}
      {state.sort !== "relevance" && <input type="hidden" name="sort" value={state.sort} />}

      {variant === "articles" && (
        <fieldset className="srch-f-group">
          <legend>Publication date</legend>
          {DATE_OPTIONS.map((option) => (
            <label key={option.id} className="srch-f-option">
              <input
                type="radio"
                name="date"
                value={option.id}
                checked={date === option.id}
                onChange={() => setDate(option.id)}
              />
              {option.label}
            </label>
          ))}
          {date === "custom" && (
            <div className="srch-f-dates">
              <label>
                <span>From</span>
                <input type="date" name="from" defaultValue={state.from ?? ""} />
              </label>
              <label>
                <span>To</span>
                <input type="date" name="to" defaultValue={state.to ?? ""} />
              </label>
            </div>
          )}
        </fieldset>
      )}

      {desks.length > 0 && (
        <fieldset className="srch-f-group">
          <legend>Desks</legend>
          {desks.slice(0, visibleDesks).map((desk) => (
            <label key={desk.slug} className="srch-f-option">
              <input
                type="checkbox"
                name="desk"
                value={desk.slug}
                defaultChecked={state.desks.includes(desk.slug)}
              />
              {desk.name}
            </label>
          ))}
          {desks.length > visibleDesks && (
            <details className="srch-f-more" open={overflowSelected || undefined}>
              <summary>Show all desks</summary>
              {desks.slice(visibleDesks).map((desk) => (
                <label key={desk.slug} className="srch-f-option">
                  <input
                    type="checkbox"
                    name="desk"
                    value={desk.slug}
                    defaultChecked={state.desks.includes(desk.slug)}
                  />
                  {desk.name}
                </label>
              ))}
            </details>
          )}
        </fieldset>
      )}

      {variant === "articles" && kinds.length > 0 && (
        <fieldset className="srch-f-group">
          <legend>Content type</legend>
          {kinds.map((kind) => (
            <label key={kind.id} className="srch-f-option">
              <input
                type="checkbox"
                name="kind"
                value={kind.id}
                defaultChecked={state.kinds.includes(kind.id)}
              />
              {kind.label}
            </label>
          ))}
        </fieldset>
      )}

      {variant === "articles" && (
        <fieldset className="srch-f-group">
          <legend>Author</legend>
          <AuthorPicker selected={selectedAuthors} onChange={setSelectedAuthors} />
        </fieldset>
      )}

      <div className="srch-f-actions">
        <button type="submit" className="button srch-f-apply">
          Apply filters
        </button>
        <button
          type="button"
          className="srch-f-reset"
          onClick={() => {
            const params = new URLSearchParams();
            if (state.q) params.set("q", state.q);
            if (state.tab !== "all") params.set("type", state.tab);
            router.push(`/search?${params.toString()}`);
          }}
        >
          Reset
        </button>
      </div>
    </form>
  );
}
