export default function WebStoriesLoading() {
  return (
    <main className="web-stories-index" aria-busy="true" aria-label="Loading Web Stories">
      <header className="page-head">
        <p className="kicker">Visual journalism</p>
        <h1>Web Stories</h1>
      </header>
      <div className="web-story-grid" aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => <div className="web-story-skeleton" key={index} />)}
      </div>
    </main>
  );
}
