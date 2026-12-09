import Link from "next/link";
import { usePathname } from "next/navigation";
import { isItemActive, type AccountMenuItem } from "./menu";

// A single menu row: optional outline icon, label, optional count badge and
// active-route highlighting via aria-current.
export default function ProfileMenuItem({
  item,
  nested = false,
  onNavigate,
}: {
  item: AccountMenuItem;
  nested?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = isItemActive(item, pathname);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={`account-item${nested ? " account-subitem" : ""}`}
      role="menuitem"
      aria-current={active ? "page" : undefined}
      data-active={active || undefined}
      onClick={onNavigate}
    >
      {!nested && <Icon className="account-item-icon" />}
      <span className="account-item-label">{item.label}</span>
      {(item.badge ?? 0) > 0 && <span className="account-badge">{item.badge}</span>}
    </Link>
  );
}
