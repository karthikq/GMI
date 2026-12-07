"use client";

// Results sort dropdown — swaps the `sort` param and resets pagination via a
// client-side navigation so the rest of the URL survives untouched.
import { useRouter } from "next/navigation";
import { useTransition } from "react";

const OPTIONS = [
  { id: "relevance", label: "Relevance" },
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "most-read", label: "Most read" },
];

export default function SortSelect({
  sort,
  params,
}: {
  sort: string;
  params: Record<string, string | string[]>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const onChange = (value: string) => {
    const qs = new URLSearchParams();
    for (const [key, raw] of Object.entries(params)) {
      for (const item of Array.isArray(raw) ? raw : [raw]) qs.append(key, item);
    }
    if (value === "relevance") qs.delete("sort");
    else qs.set("sort", value);
    qs.delete("page");
    startTransition(() => router.push(`/search?${qs.toString()}`, { scroll: false }));
  };

  return (
    <label className="srch-sort">
      <span className="srch-sort-label">Sort by</span>
      <select
        value={sort}
        disabled={pending}
        aria-label="Sort search results"
        onChange={(event) => onChange(event.target.value)}
      >
        {OPTIONS.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
