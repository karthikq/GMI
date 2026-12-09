import { ChevronIcon } from "./icons";
import type { AccountAccordion } from "./menu";
import ProfileMenuItem from "./ProfileMenuItem";

// One WORKSPACE group: a toggle row with icon + rotating chevron, and a
// smoothly expanding list of nested items set off by a vertical guide line.
export default function ProfileMenuAccordion({
  section,
  expanded,
  onToggle,
  onNavigate,
}: {
  section: AccountAccordion;
  expanded: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const Icon = section.icon;
  const bodyId = `account-acc-${section.id}`;
  return (
    <div className="account-acc">
      <button
        type="button"
        className="account-item account-acc-toggle"
        role="menuitem"
        aria-expanded={expanded}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <Icon className="account-item-icon" />
        <span className="account-item-label">{section.label}</span>
        <ChevronIcon className={`account-chev${expanded ? " open" : ""}`} />
      </button>
      <div className="account-acc-body" data-open={expanded} id={bodyId} role="group">
        <div className="account-acc-inner">
          {section.items.map((item) => (
            <ProfileMenuItem key={item.id} item={item} nested onNavigate={onNavigate} />
          ))}
        </div>
      </div>
    </div>
  );
}
