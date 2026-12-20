import NewspaperLoader from "@/components/loaders/NewspaperLoader";

// Search results skeleton — mirrors the two-column page layout while the
// server component streams in.
export default function SearchSkeleton() {
  return (
    <div className="srch-wrap srch-skeleton-wrap" aria-busy="true" aria-label="Loading search results">
      <NewspaperLoader
        size="sm"
        message="Searching stories, desks and people"
        showMessage={false}
        className="search-skeleton-indicator"
      />
      <div className="srch-head">
        <div className="srch-skel srch-skel-kicker" />
        <div className="srch-skel srch-skel-h1" />
        <div className="srch-skel srch-skel-sub" />
        <div className="srch-skel srch-skel-input" />
      </div>
      <div className="srch-layout">
        <div className="srch-aside">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="srch-skel srch-skel-filter" />
          ))}
        </div>
        <div className="srch-results">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="srch-skel-hit">
              <div className="srch-skel srch-skel-img" />
              <div className="srch-skel-lines">
                <div className="srch-skel srch-skel-line short" />
                <div className="srch-skel srch-skel-line" />
                <div className="srch-skel srch-skel-line" />
                <div className="srch-skel srch-skel-line short" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
