export function safeDiscoveryReturnHref(value?: string): string | undefined {
  if (!value) return undefined;

  try {
    const url = new URL(value, "https://gmi.local");
    if (url.origin !== "https://gmi.local" || url.pathname !== "/admin/discovery") return undefined;
    return `${url.pathname}${url.search}`;
  } catch {
    return undefined;
  }
}
