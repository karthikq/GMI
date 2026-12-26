export function resolvePullQuote(
  pullQuote: string | false | null | undefined,
  body: readonly string[],
): string | undefined {
  if (pullQuote === false) return undefined;
  if (typeof pullQuote === "string" && pullQuote.trim()) return pullQuote.trim();
  if (body.length < 4) return undefined;

  const automaticQuote = body[body.length - 1]
    .replace(/<[^>]*>/g, " ")
    .match(/^.+?[.!?](?=\s|$)/)?.[0];
  return automaticQuote?.trim();
}
