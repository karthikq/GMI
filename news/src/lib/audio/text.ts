// Article text → narration text. The stored body is an array of sanitized
// HTML blocks (the lead is prepended separately for display). For audio we
// keep only what a narrator can speak: headings, paragraphs, blockquotes and
// list items — embeds, figures, tables and code are skipped outright so raw
// markup, iframe srcs and captions never reach the TTS provider.
import { createHash } from "node:crypto";

const SKIP_TAGS = /<\s*(figure|iframe|object|embed|script|style|pre|code|table|form|svg|canvas|video|audio|picture|source|button|input|select|textarea|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
// Unbalanced/self-closing variants of the same set.
const SKIP_SELF = /<\s*(iframe|object|embed|script|style|pre|code|table|form|svg|canvas|video|audio|picture|source|button|input|select|textarea|noscript)\b[^>]*\/?\s*>/gi;
const LINE_BREAKS = /<\s*(br|\/p|\/h[1-6]|\/li|\/blockquote|\/div|\/section)\s*>/gi;
const ALL_TAGS = /<[^>]*>/g;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const decodeEntities = (text: string) =>
  text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
    if (entity[0] === "#") {
      const code =
        entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity] ?? match;
  });

// One HTML block → spoken text, or "" for blocks with nothing readable.
function blockToText(block: string): string {
  const cleaned = decodeEntities(
    String(block)
      .replace(SKIP_TAGS, " ")
      .replace(SKIP_SELF, " ")
      .replace(LINE_BREAKS, ". ")
      .replace(ALL_TAGS, " "),
  );
  // Collapse whitespace and stray sentence punctuation the tag stripping
  // leaves behind.
  return cleaned
    .replace(/\s+/g, " ")
    .replace(/(\.\s*){2,}/g, ". ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/^\.\s*/, "")
    .trim();
}

export type NarrationInput = {
  title: string;
  dek?: string;
  lead?: string;
  body: string[];
};

// The spoken script: headline, standfirst, lead, then each readable block.
// A hard ceiling protects both the provider's request limit and the monthly
// budget — a pathological body can't mint an unbounded synthesis request.
export const MAX_NARRATION_CHARS = 40_000;

export function narrationText(input: NarrationInput): string {
  const parts: string[] = [blockToText(input.title)];
  const dek = input.dek ? blockToText(input.dek) : "";
  if (dek) parts.push(dek);
  const lead = input.lead ? blockToText(input.lead) : "";
  if (lead) parts.push(lead);
  for (const block of input.body) {
    const text = blockToText(block);
    if (text) parts.push(text);
  }
  // One block per paragraph; anything not already sentence-terminated gets
  // a full stop so the narrator pauses naturally between blocks.
  const script = parts
    .filter(Boolean)
    .map((part) => (/[.!?…]"?$/.test(part) ? part : `${part}.`))
    .join("\n\n");
  return script.slice(0, MAX_NARRATION_CHARS);
}

// The version key for "has the text changed" — audio regenerates only when
// the narration script itself differs.
export function narrationHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

// Rough narration length from a character count (~15 spoken characters a
// second) — feeds the player's duration hint before real audio metadata
// exists and the stored duration for providers that can't report one.
export function estimateNarrationSeconds(chars: number): number {
  return Math.max(1, Math.round(chars / 15));
}
