"use client";

// Temporary visual-verification page for the redesigned account menu.
// Renders the real sub-components in several permission states.
import { useEffect, useRef } from "react";
import AccountMenu from "@/components/AccountMenu";
import ProfileMenuAccordion from "@/components/account/ProfileMenuAccordion";
import ProfileMenuItem from "@/components/account/ProfileMenuItem";
import ProfileSummary from "@/components/account/ProfileSummary";
import {
  personalItems,
  SUBSCRIPTION_ITEM,
  workspaceAccordions,
  type AccountPermissions,
  type PlanSummary,
} from "@/components/account/menu";
import { LogOutIcon } from "@/components/account/icons";

const FREE_PLAN: PlanSummary = { name: "Free", price: "₹0", term: "Forever", paid: false };
const PLUS_PLAN: PlanSummary = {
  name: "Premium Plus",
  price: "₹199",
  term: "Per month",
  paid: true,
  status: "ACTIVE",
};

function Body({
  permissions,
  plan,
  expanded,
}: {
  permissions: AccountPermissions;
  plan?: PlanSummary;
  expanded?: "editorial" | "admin";
}) {
  const accordions = workspaceAccordions(permissions);
  return (
    <>
      <div className="account-section" role="group" aria-label="Your account">
        <p className="account-heading" aria-hidden="true">
          Your account
        </p>
        {personalItems().map((item) => (
          <ProfileMenuItem key={item.id} item={item} />
        ))}
      </div>
      {accordions.length > 0 && (
        <>
          <hr className="account-sep" />
          <div className="account-section" role="group" aria-label="Workspace">
            <p className="account-heading" aria-hidden="true">
              Workspace
            </p>
            {accordions.map((section) => (
              <ProfileMenuAccordion
                key={section.id}
                section={section}
                expanded={expanded === section.id}
                onToggle={() => {}}
              />
            ))}
          </div>
        </>
      )}
      {plan && (
        <>
          <hr className="account-sep" />
          <div className="account-section" role="group" aria-label="Subscription">
            <ProfileMenuItem item={SUBSCRIPTION_ITEM} />
          </div>
        </>
      )}
    </>
  );
}

function Panel({
  role,
  plan,
  permissions,
  expanded,
}: {
  role: string;
  plan: PlanSummary;
  permissions: AccountPermissions;
  expanded?: "editorial" | "admin";
}) {
  return (
    <div className="account-menu-panel account-panel" style={{ position: "static" }}>
      <ProfileSummary
        name="Ananya Raghavan-Subramanian"
        email="ananya.raghavan.subramanian@goodmorningindian.example.com"
        role={role}
        plan={plan}
      />
      <div className="account-scroll">
        <Body permissions={permissions} plan={plan} expanded={expanded} />
      </div>
      <div className="account-foot">
        <button type="button" className="account-item account-signout" role="menuitem">
          <LogOutIcon className="account-item-icon" />
          <span className="account-item-label">Sign out</span>
        </button>
      </div>
    </div>
  );
}

function LiveMenu() {
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Open the real dropdown once mounted so screenshots show the live panel.
    wrap.current?.querySelector<HTMLButtonElement>(".nav-avatar")?.click();
  }, []);
  return (
    <div ref={wrap} style={{ position: "absolute", top: 8, right: 8 }}>
      <AccountMenu
        name="Ananya Raghavan-Subramanian"
        email="ananya.raghavan.subramanian@goodmorningindian.example.com"
        variant="nav"
        role="admin"
        plan={PLUS_PLAN}
        isEditorial
        canReview
        pendingApprovals={12}
        canViewAnalytics
        canViewSubscribers
        canManageLayouts
        canManageNewsletters
        canNotifyCentre
      />
    </div>
  );
}

export default function MenuPreviewPage() {
  return (
    <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }}>
      <LiveMenu />
      <Panel role="reader" plan={FREE_PLAN} permissions={{}} />
      <Panel
        role="journalist"
        plan={FREE_PLAN}
        permissions={{ isEditorial: true, canViewAnalytics: true }}
        expanded="editorial"
      />
      <Panel
        role="editor"
        plan={PLUS_PLAN}
        permissions={{ isEditorial: true, canReview: true, canViewAnalytics: true, pendingApprovals: 4 }}
        expanded="editorial"
      />
      <Panel
        role="admin"
        plan={PLUS_PLAN}
        permissions={{
          isEditorial: true,
          canReview: true,
          canViewAnalytics: true,
          canViewSubscribers: true,
          canManageLayouts: true,
          canManageNewsletters: true,
          canNotifyCentre: true,
          pendingApprovals: 12,
        }}
        expanded="admin"
      />
    </div>
  );
}
