import Link from "next/link";

export type MarketTab = { id: string; label: string };

export default function MarketTabs({
  slug,
  tabs,
  current,
}: {
  slug: string;
  tabs: MarketTab[];
  current: string;
}) {
  return (
    <nav className="mkt-tabs" role="tablist" aria-label="Instrument sections">
      {tabs.map((t) => (
        <Link
          key={t.id}
          role="tab"
          aria-selected={current === t.id}
          href={t.id === "overview" ? `/markets/${slug}` : `/markets/${slug}?tab=${t.id}`}
          className={current === t.id ? "current" : undefined}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
