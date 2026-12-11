const UNSAFE_AD_CONTENT =
  /<(?:table|blockquote|figure|iframe|video|audio|canvas|svg|button|form|input|select|textarea|object|embed)\b|data-(?:dataviz|poll|chart|interactive|embed)\b|role\s*=\s*["'](?:application|button|group|radiogroup)["']/i;

export function isSafeArticleAdParagraph(html: string): boolean {
  return (
    /^\s*<p(?:\s[^>]*)?>[\s\S]*<\/p>\s*$/i.test(html) &&
    !UNSAFE_AD_CONTENT.test(html)
  );
}

export function articleAdInsertionIndex(blocks: string[]): number {
  return blocks.findIndex(
    (block, index) =>
      index >= 3 &&
      isSafeArticleAdParagraph(block) &&
      isSafeArticleAdParagraph(blocks[index + 1] ?? ""),
  );
}
