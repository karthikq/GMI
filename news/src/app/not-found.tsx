import Link from "next/link";
import { getNavSections } from "@/lib/api";

// Reads live nav sections on every miss — under cacheComponents this must be
// a blocking route rather than a prerendered shell.
export const instant = false;

export default async function NotFound() {
  const sections = (await getNavSections()) ?? [];
  return (
    <div className="notice">
      <h1>Page not found</h1>
      <p>The story may have moved, or the address is mistyped.</p>
      <div className="notice-actions">
        <Link href="/" className="button">
          Back to the front page
        </Link>
        <Link href="/search" className="button outline">
          Search the archive
        </Link>
      </div>
      {sections.length > 0 && (
        <nav className="notice-desks" aria-label="News desks">
          {sections.slice(0, 8).map((section) => (
            <Link key={section.slug} href={`/${section.slug}`} className="tag">
              {section.name}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
