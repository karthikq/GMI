import AvatarImg from "../AvatarImg";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";
import { ROLE_LABELS, SUB_STATUS, type PlanSummary } from "./menu";

// Compact identity block pinned to the top of the account menu: avatar,
// name, truncated email, role and the current plan with its status.
export default function ProfileSummary({
  name,
  email,
  image,
  avatarSeed,
  avatarStyle,
  role,
  plan,
}: {
  name: string;
  email?: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  role?: string;
  plan?: PlanSummary;
}) {
  const roleLabel = (role && ROLE_LABELS[role]) ?? "Reader";
  const statusLabel = plan?.status ? (SUB_STATUS[plan.status] ?? plan.status) : undefined;
  return (
    <div className="account-head">
      {image || avatarSeed ? (
        <AvatarImg
          src={image}
          name={name}
          avatarSeed={avatarSeed}
          avatarStyle={avatarStyle}
          className="account-head-avatar"
          size={48}
        />
      ) : (
        <span className="account-head-avatar topbar-initials" aria-hidden="true">
          {name
            .split(/\s+/)
            .map((part) => part[0])
            .slice(0, 2)
            .join("")
            .toUpperCase()}
        </span>
      )}
      <div className="account-head-id">
        <strong className="account-name" title={name}>
          {name}
        </strong>
        {email && (
          <span className="account-email" title={email}>
            {email}
          </span>
        )}
        <span className="account-tags">
          <span className="account-role">{roleLabel}</span>
          {plan && (
            <em className={`account-menu-plan${plan.paid ? " paid" : ""}`}>
              {plan.name}
              {statusLabel ? ` · ${statusLabel}` : ""}
            </em>
          )}
        </span>
      </div>
    </div>
  );
}
