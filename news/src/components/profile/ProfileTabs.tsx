import Link from "next/link";

export type ProfileTabId = "overview" | "saved" | "history" | "stories" | "plus";

// Underline tabs — the active section is kept in the ?tab= search param so a
// refresh or the browser back button lands on the same tab.
export default function ProfileTabs({
  active,
  canPublish,
  isPlus,
}: {
  active: ProfileTabId;
  canPublish: boolean;
  isPlus?: boolean;
}) {
  const tabs: { id: ProfileTabId; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "saved", label: "Saved stories" },
    { id: "history", label: "Reading history" },
    ...(isPlus ? [{ id: "plus" as const, label: "Premium Plus" }] : []),
    ...(canPublish ? [{ id: "stories" as const, label: "Your stories" }] : []),
  ];

  return (
    <nav className="profile-tabs" aria-label="Profile sections">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={tab.id === "overview" ? "/profile" : `/profile?tab=${tab.id}`}
          className={active === tab.id ? "active" : ""}
          aria-current={active === tab.id ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
