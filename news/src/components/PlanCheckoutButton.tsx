"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Modal from "@/components/Modal";
import SubscriptionCheckout from "@/components/SubscriptionCheckout";
import { safeInternalPath } from "@/lib/paymentStatus";
import type { Plan } from "@/lib/plans";

// Paid-plan CTA on the subscribe grid — opens checkout in a modal so
// the reader never leaves the plans page.
export default function PlanCheckoutButton({
  plan,
  current,
  upgrade = false,
  upgradePending = false,
  pendingSubscriptionId,
  name,
  email,
  subscriptionId,
}: {
  plan: Plan;
  current: boolean;
  upgrade?: boolean;
  upgradePending?: boolean;
  pendingSubscriptionId?: string;
  name: string;
  email: string;
  subscriptionId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [returnPath, setReturnPath] = useState("/");
  return (
    <div className="plan-cta">
      <button
        type="button"
        className="button"
        disabled={current || upgradePending}
        onClick={() => {
          const next = safeInternalPath(
            `${window.location.pathname}${window.location.search}${window.location.hash}`,
          );
          if (window.matchMedia("(max-width: 600px)").matches) {
            router.push(
              `/subscribe/checkout?plan=${encodeURIComponent(plan.id)}&next=${encodeURIComponent(next)}`,
            );
            return;
          }
          setReturnPath(next);
          setOpen(true);
        }}
      >
        {current ? "Current plan" : upgradePending ? "Upgrade in progress" : upgrade ? "Upgrade to Premium Plus" : plan.cta}
      </button>
      {upgradePending && pendingSubscriptionId && (
        <Link
          className="side-note"
          href={`/payment/status?subscription_id=${encodeURIComponent(pendingSubscriptionId)}&next=${encodeURIComponent("/subscribe")}`}
        >
          Check upgrade status
        </Link>
      )}
      {open &&
        createPortal(
          <Modal
            label={`${plan.name} — secure payment`}
            onClose={() => setOpen(false)}
          >
            <SubscriptionCheckout
              plan={plan}
              isUpgrade={upgrade}
              returnPath={returnPath}
              subscriptionId={subscriptionId}
              name={name}
              email={email}
            />
          </Modal>,
          document.body,
        )}
    </div>
  );
}
