// Shared display helpers for the profile dashboard.

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function fmtDay(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : dayFormat.format(date);
}

// Adds the current tab's filter params to a pagination link.
export function tabHref(tab: string, params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams({ tab });
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "" && value !== 1 && value !== "all") {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query === "tab=overview" ? "/profile" : `/profile?${query}`;
}
