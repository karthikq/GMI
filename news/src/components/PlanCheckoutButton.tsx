"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import Modal from "@/components/Modal";
import SubscriptionCheckout from "@/components/SubscriptionCheckout";
import { safeInternalPath } from "@/lib/paymentStatus";
import type { Plan } from "@/lib/plans";

// Paid-plan CTA on the subscribe grid — opens checkout in a modal so
// the reader never leaves the plans page.
export default function PlanCheckoutButton({
  plan,
  current,
  name,
  email,
  phone,
  phoneVerifiedAt,
  requireVerifiedPhone,
}: {
  plan: Plan;
  current: boolean;
  name: string;
  email: string;
  phone?: string;
  phoneVerifiedAt?: Date;
  requireVerifiedPhone: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [returnPath, setReturnPath] = useState("/");
  return (
    <div className="plan-cta">
      <button
        type="button"
        className="button"
        disabled={current}
        onClick={() => {
          setReturnPath(
            safeInternalPath(`${window.location.pathname}${window.location.search}${window.location.hash}`),
          );
          setOpen(true);
        }}
      >
        {current ? "Current plan" : plan.cta}
      </button>
      {open &&
        createPortal(
          <Modal
            label={`${plan.name} — secure payment`}
            onClose={() => setOpen(false)}
          >
            <SubscriptionCheckout
              plan={plan}
              returnPath={returnPath}
              name={name}
              email={email}
              phone={phone}
              phoneVerifiedAt={phoneVerifiedAt}
              requireVerifiedPhone={requireVerifiedPhone}
            />
          </Modal>,
          document.body,
        )}
    </div>
  );
}
