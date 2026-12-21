"use client";

export type EditorTab = "publish" | "media" | "tags" | "seo";

const TABS: { id: EditorTab; label: string }[] = [
  { id: "publish", label: "Publish" },
  { id: "media", label: "Media" },
  { id: "tags", label: "Tags" },
  { id: "seo", label: "SEO" },
];

export default function EditorRailTabs({
  activeTab,
  onChange,
}: {
  activeTab: EditorTab;
  onChange: (tab: EditorTab) => void;
}) {
  return (
    <div className="studio-tabs" role="tablist" aria-label="Article settings">
      {TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={activeTab === id}
          className={activeTab === id ? "is-active" : ""}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
