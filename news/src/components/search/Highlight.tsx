import { escapeRegExp } from "@/lib/text";

// Wraps matched query terms in <mark> — the text itself is rendered as plain
// text by React, so article HTML can never reach the page unsanitised.
export default function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const wanted = terms.filter((term) => term.length >= 2);
  if (!wanted.length || !text) return <>{text}</>;
  const rx = new RegExp(`(${wanted.map(escapeRegExp).join("|")})`, "gi");
  const parts = text.split(rx);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="srch-mark">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
